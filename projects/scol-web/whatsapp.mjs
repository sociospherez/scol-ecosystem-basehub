// Optional owner-only notifications. No customer contact information leaves SQLite.
import { DatabaseSync } from 'node:sqlite';

export function notificationConfig(env) {
    const token=env.SCOL_WHATSAPP_TOKEN;
    const sender=env.SCOL_WHATSAPP_PHONE_NUMBER_ID;
    const recipient=env.SCOL_WHATSAPP_RECIPIENT;
    const template=env.SCOL_WHATSAPP_TEMPLATE;
    const version=env.SCOL_WHATSAPP_API_VERSION;
    const language=env.SCOL_WHATSAPP_TEMPLATE_LANGUAGE||'en_GB';
    if (![token,sender,recipient,template,version].some(Boolean)) return null;
    if (!token || !/^\d+$/.test(sender||'') || !/^[1-9]\d{6,14}$/.test(recipient||'') ||
        !/^[a-z0-9_]+$/.test(template||'') || !/^v\d+\.\d+$/.test(version||'') ||
        !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)) {
        console.warn('WhatsApp notifications disabled: incomplete or invalid settings.');
        return null;
    }
    return {token,sender,recipient,template,version,language};
}
function open(path) {
    const db=new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout=3000');
    return db;
}
export function migrate(path) {
    const db=open(path);
    try {
        db.exec('BEGIN IMMEDIATE');
        const columns=db.prepare('PRAGMA table_info(enquiries)').all();
        if (!columns.length) throw Error('Missing enquiry schema');
        if (!columns.some(c=>c.name==='phone')) db.exec('ALTER TABLE enquiries ADD COLUMN phone TEXT');
        db.exec(`CREATE TABLE IF NOT EXISTS enquiry_notifications (
            reference TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'pending',
            updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(reference) REFERENCES enquiries(reference)); COMMIT;`);
    } catch(error) { try {db.exec('ROLLBACK');} catch {} throw error; }
    finally {db.close();}
}
export function enqueue(db,reference) {
    db.prepare('INSERT INTO enquiry_notifications(reference) VALUES (?)').run(reference);
}
export async function deliverNext(path,config,send=fetch) {
    if(!config) return false;
    const db=open(path);
    let row;
    try {
        row=db.prepare(`UPDATE enquiry_notifications SET state='sending',updated=CURRENT_TIMESTAMP
             WHERE reference=(SELECT reference FROM enquiry_notifications WHERE state='pending' ORDER BY updated,reference LIMIT 1)
             AND state='pending' RETURNING reference`).get();
    } finally {db.close();}
    if(!row) return false;
    let state='uncertain';
    try {
        const response=await send(`https://graph.facebook.com/${config.version}/${config.sender}/messages`,{
            method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
            headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},
            body:JSON.stringify({messaging_product:'whatsapp',to:config.recipient,type:'template',
                template:{name:config.template,language:{code:config.language},
                    components:[{type:'body',parameters:[{type:'text',text:row.reference}]}]}})
        });
        if(response.ok){const data=await response.json();if(data.messages?.[0]?.id)state='accepted';}
        else if(response.status>=400&&response.status<500)state='failed';
    } catch { /* A timeout may have sent the message; do not blindly resend. */ }
    const update=open(path);
    try {update.prepare('UPDATE enquiry_notifications SET state=?,updated=CURRENT_TIMESTAMP WHERE reference=?').run(state,row.reference);}
    finally {update.close();}
    return true;
}
export function createNotifier(path,config) {
    if(!config) return {start(){},stop(){}};
    const db=open(path);
    try {db.exec("UPDATE enquiry_notifications SET state='uncertain',updated=CURRENT_TIMESTAMP WHERE state='sending'");}
    finally {db.close();}
    let timer, busy=false;
    return {
        start(){timer=setInterval(async()=>{
            if(busy)return;
            busy=true;
            try{await deliverNext(path,config);}
            catch{console.warn('WhatsApp notification processing unavailable.');}
            finally{busy=false;}
        },2000);timer.unref();},
        stop(){clearInterval(timer);}
    };
}
