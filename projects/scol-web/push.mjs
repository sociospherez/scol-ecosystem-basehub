// Optional account-free mobile alerts. The unlisted topic is a shared secret,
// not an authenticated private channel. Never publish customer data or references.
import { DatabaseSync } from 'node:sqlite';

export function pushConfig(env) {
    const topic=env.SCOL_PUSH_TOPIC;
    if(!topic)return null;
    const dailyLimit=Number(env.SCOL_PUSH_DAILY_LIMIT||100);
    if(!/^scol-[a-f0-9]{48}$/.test(topic)||!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>200){
        console.warn('Mobile push disabled: invalid topic or limit.');
        return null;
    }
    return {topic,dailyLimit};
}
function open(path) {
    const db=new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout=3000');
    return db;
}
export function migratePush(path) {
    const db=open(path);
    try {
        db.exec(`CREATE TABLE IF NOT EXISTS push_notifications (
            reference TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'pending',
            created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(reference) REFERENCES enquiries(reference));`);
    }finally{db.close();}
}
export function enqueuePush(db,reference,config) {
    db.prepare(`INSERT INTO push_notifications(reference,state)
        SELECT ?,CASE WHEN (SELECT count(*) FROM push_notifications
          WHERE created>=date('now') AND state!='limited')>=? THEN 'limited' ELSE 'pending' END`)
        .run(reference,config.dailyLimit);
}
export async function sendPush(config,send=fetch) {
    const response=await send('https://ntfy.sh/'+config.topic,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{Title:'Solutions Callout',Click:'https://solutionscallout.co.uk/admin/enquiries','Content-Type':'text/plain; charset=utf-8'},
        body:'New enquiry received. Open the secure dashboard to review.'
    });
    if(!response.ok)return response.status>=400&&response.status<500?'failed':'uncertain';
    const result=await response.json();
    return result.event==='message'&&typeof result.id==='string'?'accepted':'uncertain';
}
export async function deliverPushNext(path,config,send=fetch) {
    if(!config)return false;
    const db=open(path);
    let row;
    try{row=db.prepare(`UPDATE push_notifications SET state='sending',updated=CURRENT_TIMESTAMP
        WHERE reference=(SELECT reference FROM push_notifications WHERE state='pending' ORDER BY created,reference LIMIT 1)
        AND state='pending' RETURNING reference`).get();}
    finally{db.close();}
    if(!row)return false;
    let state='uncertain';
    try{state=await sendPush(config,send);}catch{/* Ambiguous network error: no blind retries. */}
    const update=open(path);
    try{update.prepare('UPDATE push_notifications SET state=?,updated=CURRENT_TIMESTAMP WHERE reference=?').run(state,row.reference);}
    finally{update.close();}
    return true;
}
export function createPushNotifier(path,config) {
    if(!config)return {start(){},stop(){}};
    const db=open(path);
    try{db.exec("UPDATE push_notifications SET state='uncertain' WHERE state='sending'");}finally{db.close();}
    let timer,busy=false;
    return {
        start(){timer=setInterval(async()=>{
            if(busy)return;
            busy=true;
            try{await deliverPushNext(path,config);}
            catch{console.warn('Mobile push processing unavailable.');}
            finally{busy=false;}
        },2000);timer.unref();},
        stop(){clearInterval(timer);}
    };
}
