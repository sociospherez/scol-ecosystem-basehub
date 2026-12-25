import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createSite } from './server.mjs';
import { deliverNext, notificationConfig } from './whatsapp.mjs';

const config=notificationConfig({SCOL_WHATSAPP_TOKEN:'synthetic',SCOL_WHATSAPP_PHONE_NUMBER_ID:'123',
    SCOL_WHATSAPP_RECIPIENT:'447700900456',SCOL_WHATSAPP_TEMPLATE:'scol_new_enquiry',SCOL_WHATSAPP_API_VERSION:'v27.0'});
const origin='https://example.test';
test('migration preserves existing records; new phone required; notifications queue only when configured and disclose only reference',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'scol-notification-'));
    const db=join(dir,'legacy.sqlite3');
    const old=new DatabaseSync(db);
    old.exec("CREATE TABLE enquiries(reference TEXT PRIMARY KEY,name TEXT,email TEXT,postcode TEXT,property TEXT,service TEXT,details TEXT,received DEFAULT CURRENT_TIMESTAMP); INSERT INTO enquiries(reference,name) VALUES('SC-000000000001','Legacy');");old.close();
    const server=createSite({db,origins:[origin],whatsapp:config,notificationWorker:false}).listen(0,'127.0.0.1');
    await once(server,'listening');
    // Stop the automatic worker: test delivery deterministically using a mocked provider.
    await new Promise(resolve=>server.close(resolve));
    const fresh=createSite({db,origins:[origin]}).listen(0,'127.0.0.1');await once(fresh,'listening');
    const payload={name:'Synthetic Customer',email:'synthetic@example.test',postcode:'RM1',phone:'07700 900123',property:'Home',service:'CCTV',details:'Synthetic private notes'};
    let base='http://127.0.0.1:'+fresh.address().port;
    const submit=(value)=>fetch(base+'/api/enquiries',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(value)});
    assert.equal((await submit({...payload,phone:''})).status,400);
    assert.equal((await submit(payload)).status,200);
    await new Promise(resolve=>fresh.close(resolve));
    const active=createSite({db,origins:[origin],whatsapp:config,notificationWorker:false}).listen(0,'127.0.0.1');await once(active,'listening');
    t.after(async()=>{if(active.listening)await new Promise(resolve=>active.close(resolve));rmSync(dir,{recursive:true});});
    base='http://127.0.0.1:'+active.address().port;
    const response=await submit(payload);assert.equal(response.status,200);const {reference}=await response.json();
    await new Promise(resolve=>active.close(resolve));
    const c=new DatabaseSync(db);
    try {
        assert.equal(c.prepare("SELECT phone FROM enquiries WHERE reference='SC-000000000001'").get().phone,null);
        assert.equal(c.prepare('SELECT phone FROM enquiries WHERE reference=?').get(reference).phone,payload.phone);
        assert.equal(c.prepare('SELECT count(*) count FROM enquiry_notifications').get().count,1);
        assert.equal(c.prepare('SELECT state FROM enquiry_notifications WHERE reference=?').get(reference).state,'pending');
        let calls=0;
        assert.equal(await deliverNext(db,config,async(url,req)=>{
            calls++;assert.equal(url,'https://graph.facebook.com/v27.0/123/messages');
            const message=JSON.parse(req.body);assert.equal(message.to,config.recipient);
            assert.equal(message.template.components[0].parameters[0].text,reference);
            for(const data of Object.values(payload))assert.ok(!req.body.includes(data));
            return {ok:true,json:async()=>({messages:[{id:'synthetic-id'}]})};
        }),true);
        assert.equal(c.prepare('SELECT state FROM enquiry_notifications WHERE reference=?').get(reference).state,'accepted');
        assert.equal(await deliverNext(db,config,async()=>{calls++;}),false);assert.equal(calls,1);
        c.prepare("INSERT INTO enquiry_notifications(reference) VALUES('SC-000000000001')").run();
        assert.equal(await deliverNext(db,config,async()=>{throw Error('Synthetic timeout');}),true);
        assert.equal(c.prepare("SELECT state FROM enquiry_notifications WHERE reference='SC-000000000001'").get().state,'uncertain');
    }finally{c.close();}
});
