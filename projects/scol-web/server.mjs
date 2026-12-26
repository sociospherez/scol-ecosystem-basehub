import { createServer } from 'node:http';
import { createAdmin } from './admin.mjs';
import { notificationConfig, migrate, enqueue, createNotifier } from './whatsapp.mjs';
import { pushConfig, migratePush, enqueuePush, createPushNotifier } from './push.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const routes = ['/api/enquiries', '/api/newsletter'];
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
    '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml',
    '.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf',
    '.gif':'image/gif','.ico':'image/x-icon','.avif':'image/avif'};

function inside(parent, child) {
    const rel = relative(parent, child);
    return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

export function settings(env) {
    const db = env.SCOL_DB;
    const port = Number(env.SCOL_PORT);
    const origins = (env.SCOL_ORIGINS || '').split(',').map(s => s.trim());
    if (!db || !isAbsolute(db) || inside(resolve(root, '../..'), db) || extname(db) !== '.sqlite3')
        throw Error('Use an absolute .sqlite3 path outside the repository');
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid SCOL_PORT');
    for (const origin of origins) {
        const url = new URL(origin);
        if (url.origin !== origin || origin.includes('*') ||
            !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')))
            throw Error('Expected an exact HTTPS or local loopback origin');
    }
    return {db, port, origins, adminHash:env.SCOL_ADMIN_PASSWORD_SHA256, whatsapp:notificationConfig(env), push:pushConfig(env)};
}

export function initialise(path) {
    mkdirSync(dirname(path), {recursive:true, mode:0o700});
    const db = new DatabaseSync(path);
    try {
        db.exec(`BEGIN;
          CREATE TABLE IF NOT EXISTS enquiries (
            reference TEXT PRIMARY KEY, name TEXT, email TEXT, postcode TEXT,
            property TEXT, service TEXT, details TEXT, received DEFAULT CURRENT_TIMESTAMP, phone TEXT);
          CREATE TABLE IF NOT EXISTS newsletter (
            email TEXT PRIMARY KEY COLLATE NOCASE, consent TEXT, subscribed DEFAULT CURRENT_TIMESTAMP);
          COMMIT;`);
    } finally { db.close(); }
    migrate(path);
    migratePush(path);
}

function fields(data, newsletter) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    const text = (v,n) => typeof v === 'string' && v.length <= n && !v.includes('\0') && v.trim();
    const email = text(data.email,254);
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    if (newsletter) return data.consent === true ? [email] : undefined;
    const phone=text(data.phone,32);
    if (!phone || !/^\+?[0-9(). -]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))) return;
    const values = [text(data.name,120),email,text(data.postcode,12),text(data.property,40),text(data.service,100)];
    const details = data.details === undefined ? '' : data.details;
    if (!values.every(Boolean) || typeof details !== 'string' || details.length > 3000 || details.includes('\0')) return;
    return [...values,details.trim(),phone];
}

function save(path, values, newsletter, whatsapp, push) {
    if (!existsSync(path)) throw Error('Storage offline');
    const db = new DatabaseSync(path);
    try {
        db.exec('PRAGMA busy_timeout=3000');
        if (newsletter) {
            db.prepare('INSERT INTO newsletter(email,consent) VALUES (?,?) ON CONFLICT(email) DO NOTHING')
                .run(values[0], 'Footer signup for Solutions Callout security and connectivity emails v1');
            return {subscribed:true};
        }
        const reference = 'SC-' + randomBytes(6).toString('hex').toUpperCase();
        db.exec('BEGIN IMMEDIATE');
        db.prepare('INSERT INTO enquiries(reference,name,email,postcode,property,service,details,phone) VALUES (?,?,?,?,?,?,?,?)')
            .run(reference,...values);
        if (whatsapp) enqueue(db,reference);
        if (push) enqueuePush(db,reference,push);
        db.exec('COMMIT');
        return {reference};
    } finally { db.close(); }
}

function staticFile(path, res) {
    try {
        const name = decodeURIComponent(path.slice(1)) || 'index.html';
        if (!['index.html','PrivacyPo.html','partnership.html','smart-security.html','corporate.html'].includes(name)
            && !/^assets\/(css|js|images|fonts|webfonts)\//.test(name)) return false;
        if (name.includes('..') || /[\\:]/.test(name)) return false;
        const file = realpathSync(join(root,name));
        const mime = types[extname(file).toLowerCase()];
        if (!inside(root,file) || !mime) return false;
        const bytes = readFileSync(file);
        res.setHeader('Content-Type',mime);
        res.end(bytes);
        return true;
    } catch { return false; }
}

export function createSite({db,origins,adminHash,whatsapp,push,notificationWorker=true}) {
    if (!existsSync(db)) throw Error('Missing database. Run --init explicitly.');
    migrate(db);
    migratePush(db);
    const notifier=createNotifier(db,notificationWorker?whatsapp:null);
    const pushNotifier=createPushNotifier(db,notificationWorker?push:null);
    const admin = createAdmin({db,origins,adminHash,push});
    const server = createServer({requestTimeout:15000}, async (req,res) => {
        const path = req.url.split('?')[0];
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Cache-Control','no-store');
        function reply(status, body = {error:status}) {
            res.writeHead(status, {'Content-Type':'application/json'});
            res.end(JSON.stringify(body));
        }
        if (path === '/admin/enquiries' || path === '/admin/enquiries/') {
            try { await admin(req,res); } catch { if (!res.headersSent) reply(503); else res.end(); }
            return;
        }
        if (!routes.includes(path)) {
            if (['GET','HEAD'].includes(req.method) && staticFile(path,res)) return;
            return reply(404);
        }
        if (req.method !== 'POST') {
            res.setHeader('Allow','POST');
            return reply(405);
        }
        if (!origins.includes(req.headers.origin)) return reply(403);
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
        if (Number(req.headers['content-length']) > 20000) return reply(413);
        let values;
        const newsletter = path === '/api/newsletter';
        try {
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
                size += chunk.length;
                if (size > 20000) return reply(413);
                chunks.push(chunk);
            }
            values = fields(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))),newsletter);
        } catch { return reply(400); }
        if (!values) return reply(400);
        try { reply(200,save(db,values,newsletter,whatsapp,push)); }
        catch { reply(503); }
    });
    server.once('listening',()=>{notifier.start();pushNotifier.start();});
    server.once('close',()=>{notifier.stop();pushNotifier.stop();});
    return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const config = settings(process.env);
    if (process.argv.includes('--init')) initialise(config.db);
    else createSite(config).listen(config.port,'127.0.0.1');
}



