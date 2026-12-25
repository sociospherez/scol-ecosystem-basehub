import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { settings, initialise, createSite } from './server.mjs';

const origin = 'https://staging.example.com';
const sample = {name:"O'Neil",email:'test@example.com',postcode:'RM1',phone:'07700 900123',property:'Home',
    service:'Networking and connectivity',details:'Assessment\nOffice & kitchen — Wi-Fi'};

async function fixture(t) {
    const directory = mkdtempSync(join(tmpdir(),'scol-test-'));
    const db = join(directory,'contacts.sqlite3');
    const config = settings({SCOL_PORT:'8769',SCOL_DB:db,SCOL_ORIGINS:origin});
    initialise(db);
    let server;
    const stop = () => new Promise(resolve => server.close(resolve));
    async function start() {
        server = createSite(config).listen(0,'127.0.0.1');
        await once(server,'listening');
    }
    await start();
    t.after(async () => {
        await stop();
        rmSync(directory,{recursive:true});
    });
    const base = () => 'http://127.0.0.1:' + server.address().port;
    async function request(path, data, expected=200, headers={}) {
        const response = await fetch(base()+'/api/'+path, {method:'POST',
            headers:{Origin:origin,'Content-Type':'application/json',...headers},
            body:typeof data === 'string' ? data : JSON.stringify(data)});
        assert.equal(response.status,expected);
        assert.equal(response.headers.get('cache-control'),'no-store');
        return response.json();
    }
    const rows = sql => {
        const conn = new DatabaseSync(db,{readOnly:true});
        try {return conn.prepare(sql).all();} finally {conn.close();}
    };
    return {request,db,rows,base,restart:async()=>{await stop();await start();}};
}

test('references and assessment persist after restart',async t=>{
    const f=await fixture(t);
    const first=await f.request('enquiries',sample);
    assert.match(first.reference,/^SC-[A-F0-9]{12}$/);
    await f.restart();
    assert.notEqual((await f.request('enquiries',sample)).reference,first.reference);
    const row=f.rows('select * from enquiries order by rowid')[0];
    assert.equal(row.reference,first.reference);
    assert.equal(row.details,sample.details);
    assert.equal(row.name,sample.name);
    assert.equal(row.phone,sample.phone);
    assert.equal(f.rows('select * from newsletter').length,0);
});
test('concurrent signups deduplicate, separate from enquiries',async t=>{
    const f=await fixture(t);
    await Promise.all(['TEST@example.com','test@example.com'].map(async email=>
        assert.equal((await f.request('newsletter',{email,consent:true})).subscribed,true)));
    assert.equal(f.rows('select * from newsletter where subscribed is not null and consent is not null').length,1);
    assert.equal(f.rows('select * from enquiries').length,0);
});
test('invalid submissions are rejected',async t=>{
    const f=await fixture(t);
    for(const data of ['{',[],null,{...sample,email:'bad'},{...sample,phone:undefined},{...sample,phone:'abc'},{...sample,phone:'12345'},{...sample,name:' '},{...sample,details:'x'.repeat(3001)}])
        await f.request('enquiries',data,400);
    for(const consent of [false,'true',undefined]) await f.request('newsletter',{email:sample.email,consent},400);
    assert.equal(f.rows('select * from enquiries').length,0);
    assert.equal(f.rows('select * from newsletter').length,0);
});
test('origin, MIME, method and body limits',async t=>{
    const f=await fixture(t);
    await f.request('enquiries',sample,403,{Origin:origin+'.example.org'});
    await f.request('newsletter',{},403,{Origin:'null'});
    await f.request('newsletter',{},415,{'Content-Type':'text/plain'});
    await f.request('enquiries','x'.repeat(20001),413);
    await f.request('missing',{},404);
    assert.equal((await fetch(f.base()+'/api/enquiries')).status,405);
});
test('no false confirmation on storage failure',async t=>{
    const f=await fixture(t);
    renameSync(f.db,f.db+'.offline');
    assert.equal((await f.request('enquiries',sample,503)).reference,undefined);
    assert.throws(()=>createSite({db:f.db,origins:[origin]}));
});
test('configuration fails closed',()=>{
    const env={SCOL_DB:join(tmpdir(),'test.sqlite3'),SCOL_PORT:'8769',SCOL_ORIGINS:origin};
    for(const s of ['http://example.com','*',origin+'/path','']) assert.throws(()=>settings({...env,SCOL_ORIGINS:s}));
    assert.throws(()=>settings({...env,SCOL_DB:join(process.cwd(),'unsafe.sqlite3')}));
});
test('real form handlers against loopback',async t=>{
    const f=await fixture(t);
    await promisify(execFile)(process.execPath,['test_contact.cjs',new URL(f.base()).port,origin],{cwd:import.meta.dirname});
    assert.equal(f.rows('select details from enquiries')[0].details,'Office & kitchen');
    assert.equal(f.rows('select * from newsletter').length,1);
});
test('site pages and assets served without exposing private files',async t=>{
    const f=await fixture(t);
    for(const page of ['/','/index.html','/PrivacyPo.html','/partnership.html','/smart-security.html','/corporate.html']){
        const res=await fetch(f.base()+page);
        assert.equal(res.status,200);
        const html=(await res.text()).replace(/<!--[\s\S]*?-->/g,'');
        if(page==='/corporate.html') continue;
        for(const [,asset] of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)){
            const r=await fetch(f.base()+'/'+asset,{method:'HEAD'});
            assert.equal(r.status,200,asset);
        }
    }
    for(const path of ['/server.mjs','/contacts.sqlite3','/API.md','/assets/email-templates/contact-form.php'])
        assert.equal((await fetch(f.base()+path)).status,404);
});

