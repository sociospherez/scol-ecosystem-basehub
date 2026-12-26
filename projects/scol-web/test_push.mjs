import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { initialise,createSite } from './server.mjs';
import { pushConfig,deliverPushNext } from './push.mjs';
const origin='https://example.test',password='synthetic-test-password',topic='scol-'+'a'.repeat(48);
const push=pushConfig({SCOL_PUSH_TOPIC:topic,SCOL_PUSH_DAILY_LIMIT:'1'});
test('push is private, capped, queued with enquiry and sends no customer data',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'scol-push-')),db=join(dir,'contacts.sqlite3');initialise(db);
    const server=createSite({db,origins:[origin],push,notificationWorker:false,
        adminHash:createHash('sha256').update(password).digest('hex')}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true});});
    const base='http://127.0.0.1:'+server.address().port, url=base+'/api/enquiries';
    const body={name:'Synthetic customer',email:'test@example.test',phone:'07700 900123',postcode:'RM1',property:'Home',service:'CCTV',details:'private details'};
    const submit=async()=>{const r=await fetch(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);const data=await r.json();assert.ok(!JSON.stringify(data).includes(topic));return data.reference;};
    const first=await submit(),second=await submit();
    const c=new DatabaseSync(db);
    try {
        assert.equal(c.prepare('SELECT count(*) count FROM enquiries').get().count,2);
        assert.equal(c.prepare('SELECT state FROM push_notifications WHERE reference=?').get(first).state,'pending');
        assert.equal(c.prepare('SELECT state FROM push_notifications WHERE reference=?').get(second).state,'limited');
        assert.equal(await deliverPushNext(db,push,async(url,request)=>{
            assert.equal(url,'https://ntfy.sh/'+topic);
            assert.equal(request.headers.Click,'https://solutionscallout.co.uk/admin/enquiries');
            assert.equal(request.body,'New enquiry received. Open the secure dashboard to review.');
            for(const value of [...Object.values(body),first])assert.ok(!request.body.includes(value));
            return {ok:true,json:async()=>({event:'message',id:'synthetic'})};
        }),true);
        assert.equal(c.prepare('SELECT state FROM push_notifications WHERE reference=?').get(first).state,'accepted');
        assert.equal(await deliverPushNext(db,push,async()=>{throw Error('must not send limited item');}),false);
        const anon=await fetch(base+'/admin/enquiries');assert.equal(anon.status,401);assert.ok(!(await anon.text()).includes(topic));
        const staff=await fetch(base+'/admin/enquiries',{headers:{Authorization:'Basic '+Buffer.from('admin:'+password).toString('base64')}});
        assert.equal(staff.status,200);assert.match(staff.headers.get('cache-control'),/no-store/);
        const html=await staff.text();assert.ok(html.includes(topic));assert.ok(html.includes('Accepted by ntfy'));assert.ok(html.includes('Daily limit reached'));
    }finally{c.close();}
});
