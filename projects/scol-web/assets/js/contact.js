document.querySelectorAll('#quote-form, .scol-news').forEach(form => {
    const newsletter = form.classList.contains('scol-news');
    const status = form.querySelector('[role="status"]');
    const value = id => form.querySelector('#' + id).value.trim();

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (form.hasAttribute('aria-busy')) return;
        const data = newsletter ? { email: value('news-email'), consent: true } : {
            name: value('name'), email: value('reply-email'), property: value('property'),
            postcode: value('postcode'), service: value('service'), details: value('details')
        };
        if (event.submitter?.value === 'whatsapp') {
            const message = ['Hello Solutions Callout,', 'I would like to discuss a property enquiry.',
                ...Object.entries(data).map(([key, text]) => key + ': ' + (text || 'Not provided'))
            ].join('\n');
            window.open(document.getElementById('whatsapp-chat').href + '?text=' +
                encodeURIComponent(message), '_blank', 'noopener,noreferrer');
            status.textContent = 'Press Send in WhatsApp to complete your enquiry.';
            return;
        }
        form.setAttribute('aria-busy', 'true');
        status.textContent = 'Saving…';
        try {
            const response = await fetch(form.action, {
                method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
            });
            if (response.status === 400) {
                status.textContent = 'Please check your email address and required fields.';
                return;
            }
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (newsletter ? result.subscribed !== true : !/^SC-[A-F0-9]{12}$/.test(result.reference)) {
                throw new Error();
            }
            form.reset();
            status.textContent = newsletter ? 'Thanks for subscribing to our newsletter.' :
                'Enquiry received. Keep your reference number ' + result.reference + ' for follow-up.';
        } catch {
            status.textContent = 'We couldn’t confirm receipt. Please try again or call 07404 240 893.';
        } finally {
            form.removeAttribute('aria-busy');
        }
    });
});
