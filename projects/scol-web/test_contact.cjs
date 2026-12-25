// Minimal DOM adapter for the real form handlers, backed by the temporary HTTP server.
const assert = require('node:assert/strict');
const [port, origin] = process.argv.slice(2);
const nativeFetch = global.fetch;
global.fetch = (url, options) => nativeFetch(url, {
    ...options, headers: {...options.headers, Origin: origin}
});
function form(route) {
    const status = {};
    const values = {name: 'Sam Test', postcode: 'RM1', property: 'Home',
        service: 'Networking and connectivity', details: 'Office & kitchen',
        'reply-email': 'sam@example.com', phone:'07700 900123', 'news-email': 'test@example.com'};
    return {
        status, values, action: 'http://127.0.0.1:' + port + '/api/' + route,
        classList: {contains: name => name === 'scol-news' && route === 'newsletter'},
        querySelector: key => key.startsWith('#') ? {value: values[key.slice(1)]} : status,
        addEventListener(event, handler) { this.submit = () => handler({preventDefault() {}}); },
        hasAttribute() { return this.busy; },
        setAttribute() { this.busy = true; },
        removeAttribute() { this.busy = false; },
        reset() { this.cleared = true; }
    };
}
const enquiry = form('enquiries'), newsletter = form('newsletter');
global.document = {querySelectorAll: () => [enquiry, newsletter], getElementById: () => null};
require('./assets/js/contact.js');
async function run() {
    await Promise.all([enquiry.submit(), enquiry.submit(), newsletter.submit()]);
    assert.match(enquiry.status.textContent, /SC-[A-F0-9]{12}/);
    assert.match(newsletter.status.textContent, /Thanks for subscribing/);
    assert.ok(enquiry.cleared && newsletter.cleared);
    enquiry.cleared = false;
    enquiry.values.name = ' ';
    await enquiry.submit();
    assert.match(enquiry.status.textContent, /required fields/);
    assert.ok(!enquiry.cleared && !enquiry.busy);
}
run().catch(error => { console.error(error); process.exitCode = 1; });

