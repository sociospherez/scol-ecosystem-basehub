import { DatabaseSync } from 'node:sqlite';
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const statuses = ['New enquiry','Assigned','Dispatched','In progress','Completed','Cancelled'];
const payments = ['Not requested','Awaiting payment','Paid'];
const path = '/admin/enquiries';
const intelligencePath = '/admin/intelligence';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options = (items,value) => items.map(s => '<option'+(s===value?' selected':'')+'>'+esc(s)+'</option>').join('');
const hash = value => createHash('sha256').update(value).digest();

function open(db) {
    const conn = new DatabaseSync(db);
    conn.exec('PRAGMA busy_timeout=3000');
    return conn;
}
export function createAdmin({db,origins,adminHash,push}) {
    if (adminHash && !/^[a-fA-F0-9]{64}$/.test(adminHash)) throw Error('Invalid SCOL_ADMIN_PASSWORD_SHA256');
    const expected = adminHash ? Buffer.from(adminHash,'hex') : null;
    if (expected) {
        const conn = open(db);
        try {conn.exec(`CREATE TABLE IF NOT EXISTS enquiry_tracking (
            reference TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'New enquiry',
            payment TEXT NOT NULL DEFAULT 'Not requested', assigned TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '', updated TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(reference) REFERENCES enquiries(reference))`);} finally {conn.close();}
    }
    let failed=0, windowStarted=0;
    return async (req,res) => {
        const url = new URL(req.url,'http://127.0.0.1');
        const intelligence = url.pathname === intelligencePath || url.pathname === intelligencePath+'/';
        if (!intelligence && url.pathname !== path && url.pathname !== path+'/') return false;
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('X-Frame-Options','DENY');
        res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
        res.setHeader('Referrer-Policy','no-referrer');
        res.setHeader('X-Content-Type-Options','nosniff');
        const end=(code,body='')=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(body);return true;};
        if(!expected) return end(404);
        let credentials='';
        const auth=req.headers.authorization;
        if(typeof auth==='string' && auth.length<1024 && auth.startsWith('Basic '))
            credentials=Buffer.from(auth.slice(6),'base64').toString('utf8');
        if (!credentials.startsWith('admin:') || !timingSafeEqual(hash(credentials.slice(6)),expected)) {
            // ARR is local, so do not trust forwarded client addresses. Throttle
            // failed credentials globally without blocking the valid owner.
            const now=Date.now();
            if(now-windowStarted>=60000){windowStarted=now;failed=0;}
            if(++failed>10){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((windowStarted+60000-now)/1000))));return end(429,'Too many unsuccessful login attempts. Try again shortly.');}
            res.setHeader('WWW-Authenticate','Basic realm="Solutions Callout staff", charset="UTF-8"');
            return end(401,'Staff login required.');
        }
        if(intelligence) {
            if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return end(405);}
            // The template is shipped alongside the private API, never under www/assets.
            const nonce = randomBytes(18).toString('base64');
            const html = readFileSync(new URL('./intelligence.html',import.meta.url),'utf8')
                .replace('<script>', '<script nonce="'+nonce+'">');
            res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src data:; connect-src https://data.police.uk; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
            res.setHeader('X-Robots-Tag','noindex, nofollow');
            res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
            res.end(req.method==='HEAD'?undefined:html);
            return true;
        }
        if(req.method==='POST') {
            if(!origins.includes(req.headers.origin)) return end(403);
            if(req.headers['content-type']?.split(';')[0].trim()!=='application/x-www-form-urlencoded') return end(415);
            const chunks=[]; let size=0;
            for await(const chunk of req) {
                size+=chunk.length;
                if(size>12000) return end(413);
                chunks.push(chunk);
            }
            const p=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
            const ref=p.get('reference'), status=p.get('status'), payment=p.get('payment');
            const assigned=p.get('assigned')?.trim(), notes=p.get('notes')?.trim();
            if(!/^SC-[A-F0-9]{12}$/.test(ref||'') || !statuses.includes(status) || !payments.includes(payment)
              || assigned===undefined || assigned.length>120 || notes===undefined || notes.length>2000) return end(400,'Invalid tracking details.');
            const conn=open(db);
            try {
                const result=conn.prepare(`INSERT INTO enquiry_tracking(reference,status,payment,assigned,notes)
                    SELECT reference,?,?,?,? FROM enquiries WHERE reference=?
                    ON CONFLICT(reference) DO UPDATE SET status=excluded.status,payment=excluded.payment,
                    assigned=excluded.assigned,notes=excluded.notes,updated=CURRENT_TIMESTAMP`).run(status,payment,assigned,notes,ref);
                if(!result.changes) return end(404,'Enquiry not found.');
            } finally {conn.close();}
            res.writeHead(303,{Location:path});res.end();return true;
        }
        if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD, POST');return end(405);}
        const search=(url.searchParams.get('q')||'').slice(0,120);
        const status=url.searchParams.get('status')||'';
        const payment=url.searchParams.get('payment')||'';
        const page=Math.min(100000,Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1));
        const conn=open(db);
        let rows,counts,waiting;
        try {
            counts=conn.prepare(`SELECT coalesce(t.status,'New enquiry') AS status,count(*) AS count
              FROM enquiries e LEFT JOIN enquiry_tracking t ON e.reference=t.reference GROUP BY 1`).all();
            waiting=conn.prepare("SELECT count(*) AS n FROM enquiry_tracking t JOIN enquiries e ON t.reference=e.reference WHERE payment='Awaiting payment'").get().n;
            rows=conn.prepare(`SELECT e.*,coalesce(t.status,'New enquiry') AS status,coalesce(t.payment,'Not requested') AS payment,
                coalesce(t.assigned,'') AS assigned,coalesce(t.notes,'') AS notes,t.updated,n.state AS notification_state,pn.state AS push_state
                FROM enquiries e LEFT JOIN enquiry_tracking t ON e.reference=t.reference LEFT JOIN enquiry_notifications n ON n.reference=e.reference LEFT JOIN push_notifications pn ON pn.reference=e.reference
                WHERE (?='' OR coalesce(t.status,'New enquiry')=?) AND (?='' OR coalesce(t.payment,'Not requested')=?) AND (?='' OR instr(lower(e.reference),lower(?))>0)
                ORDER BY e.received DESC,e.reference DESC LIMIT 51 OFFSET ?`).all(status,status,payment,payment,search,search,(page-1)*50);
        } finally {conn.close();}
        const n=s=>counts.find(c=>c.status===s)?.count||0;
        const link=p=>path+'?'+new URLSearchParams({q:search,status,payment,page:p});
        const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Enquiries | Solutions Callout</title><style>body{margin:0;font:16px system-ui,sans-serif;background:#f5f4fa;color:#19192a}main{max-width:1100px;margin:auto;padding:24px}header{background:#272044;color:#fff;padding:18px 24px;font-weight:700}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.card,article{background:#fff;border:1px solid #dedce8;border-radius:12px;padding:16px;margin-bottom:12px}.card b{display:block;color:#5735a7;font-size:24px}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.row>*{flex:1;min-width:130px}label{display:block;font-size:.85rem;font-weight:600}input,select,textarea,button{box-sizing:border-box;width:100%;font:inherit;padding:9px;border:1px solid #c9c5d5;border-radius:7px;margin:4px 0}button{background:#5635a8;color:#fff;border:none;cursor:pointer}summary{cursor:pointer;font-weight:650}.meta{color:#5a5868;font-size:.9rem;overflow-wrap:anywhere}pre{white-space:pre-wrap;font:inherit;overflow-wrap:anywhere}h1{margin-top:0}a{color:#5635a8}details[open] summary{margin-bottom:12px}.pill{background:#ede7fa;color:#5635a8;padding:4px 9px;border-radius:20px;font-size:.85rem;display:inline-block}</style><body><header>Solutions Callout Ltd · Staff <nav aria-label="Staff navigation" style="display:inline;margin-left:16px;font-weight:500"><a style="color:#fff" href="/admin/enquiries" aria-current="page">Enquiries</a> · <a style="color:#fff" href="/admin/intelligence">Intelligence</a></nav></header><main><h1>Enquiries</h1>'+ (push?'<details class="card"><summary>Mobile notifications · Enabled</summary><p>Install the ntfy app, then subscribe to this unlisted topic. Treat it like a password. Only generic alerts are sent, no customer details.</p><p><code style="overflow-wrap:anywhere">'+esc(push.topic)+'</code></p><p>Server: ntfy.sh · Daily alert limit: '+esc(push.dailyLimit)+'</p><p><a href="https://ntfy.sh/'+esc(push.topic)+'" rel="noreferrer noopener">Open notification channel</a></p></details>':'')+'<div class="summary">'+statuses.map(s=>'<div class="card"><span>'+esc(s)+'</span><b>'+n(s)+'</b></div>').join('')+'<div class="card"><span>Awaiting payment</span><b>'+waiting+'</b></div></div><form class="row card" method="get" action="'+path+'"><label>Search reference<input name="q" value="'+esc(search)+'"></label><label>Status<select name="status"><option value="">All statuses</option>'+options(statuses,status)+'</select></label><label>Payment<select name="payment"><option value="">All payments</option>'+options(payments,payment)+'</select></label><button>Filter</button></form>'+
            rows.slice(0,50).map(e=>'<article><details><summary>'+esc(e.reference)+' · '+esc(e.name)+' · '+esc(e.service)+' <span class="pill">'+esc(e.status)+'</span> <span class="pill">'+esc(e.payment)+'</span></summary><p class="meta">Received: '+esc(e.received)+' · '+esc(e.postcode)+' · '+esc(e.property)+' · '+esc(e.email)+' · Phone: '+esc(e.phone||'Not provided')+'</p><p class="meta">Mobile push: '+esc(({pending:'Queued',sending:'Sending',accepted:'Accepted by ntfy',failed:'Failed',uncertain:'Delivery uncertain',limited:'Daily limit reached'})[e.push_state]||'Not queued')+' · WhatsApp notification: '+esc(({pending:'Queued',sending:'Sending',accepted:'Accepted by WhatsApp',failed:'Failed',uncertain:'Delivery uncertain'})[e.notification_state]||'Not configured / not queued')+'</p><pre>'+esc(e.details)+'</pre><form method="post" action="'+path+'"><input type="hidden" name="reference" value="'+esc(e.reference)+'"><div class="row"><label>Job status<select name="status">'+options(statuses,e.status)+'</select></label><label>Payment status<select name="payment">'+options(payments,e.payment)+'</select></label><label>Assigned to<input name="assigned" maxlength="120" value="'+esc(e.assigned)+'"></label></div><label>Internal notes<textarea name="notes" maxlength="2000" rows="3">'+esc(e.notes)+'</textarea></label><button>Save changes</button></form><p class="meta">Last updated: '+esc(e.updated||'Not yet updated')+'</p></details></article>').join('')+
            (!rows.length?'<p>No enquiries match.</p>':'')+'<nav>'+ (page>1?'<a href="'+esc(link(page-1))+'">Previous</a> · ':'')+'Page '+page+(rows.length>50?' · <a href="'+esc(link(page+1))+'">Next</a>':'')+'</nav></main></body></html>';
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(req.method==='HEAD'?undefined:html);return true;
    };
}


