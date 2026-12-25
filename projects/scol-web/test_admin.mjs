import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { createSite, initialise } from './server.mjs';
const origin='https://example.test', password='synthetic-only-not-a-production-credential';
const auth='Basic '+Buffer.from('admin:'+password).toString('base64');
const sample={name:'<script>alert(1)</script>',email:'synthetic@example.test',postcode:'RM1',phone:'07700 900123',property:'Home',service:'CCTV',details:'Test'};
test('admin disabled by default, authenticated tracking preserves enquiry and payment independently',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'scol-admin-'));
    const db=join(dir,'contacts.sqlite3');initialise(db);
    let server;
    async function start(adminHash){server=createSite({db,origins:[origin],adminHash}).listen(0,'127.0.0.1');await once(server,'listening');}
    const stop=()=>new Promise(resolve=>server.close(resolve));
    const url=p=>'http://127.0.0.1:'+server.address().port+p;
    const page='/admin/enquiries';
    t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true});});
    await start();
    assert.equal((await fetch(url(page),{headers:{Authorization:auth}})).status,404);
    const enquiry=await fetch(url('/api/enquiries'),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(sample)});
    assert.equal(enquiry.status,200);const {reference}=await enquiry.json();
    await stop();
    const adminHash=createHash('sha256').update(password).digest('hex');
    await start(adminHash);
    assert.equal((await fetch(url(page))).status,401);
    const view=await fetch(url(page),{headers:{Authorization:auth}});
    assert.equal(view.status,200);assert.match(view.headers.get('cache-control'),/no-store/);
    const html=await view.text();assert.ok(html.includes(reference));assert.ok(html.includes(sample.phone));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>alert'));
    const data={reference,status:'Completed',payment:'Awaiting payment',assigned:'Engineer 1',notes:'Confirmed'};
    const update=(values,headers={})=>fetch(url(page),{method:'POST',redirect:'manual',headers:{Authorization:auth,Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(values)});
    assert.equal((await update(data,{Origin:'https://evil.test'})).status,403);
    assert.equal((await update(data,{Authorization:'Basic eA=='})).status,401);
    assert.equal((await update({...data,status:'Bogus'})).status,400);
    assert.equal((await update({...data,reference:'SC-000000000000'})).status,404);
    assert.equal((await update(data)).status,303);
    await stop();await start(adminHash);
    const conn=new DatabaseSync(db,{readOnly:true});
    try{assert.equal(conn.prepare('SELECT status FROM enquiry_tracking').get().status,'Completed');assert.equal(conn.prepare('SELECT payment FROM enquiry_tracking').get().payment,'Awaiting payment');assert.equal(conn.prepare('SELECT name FROM enquiries').get().name,sample.name);}finally{conn.close();}
    for(let i=0;i<10;i++) assert.equal((await fetch(url(page))).status,401);
    assert.equal((await fetch(url(page))).status,429);
    const filtered=await fetch(url(page+'?status=Completed'),{headers:{Authorization:auth}});
    assert.match(await filtered.text(),/Awaiting payment/);
});

