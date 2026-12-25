// The customer receipt uses only the reference returned by the existing API.
// Never include email, name, address or enquiry details in the QR payload.
function showEnquiryReceipt(reference) {
    const panel = document.getElementById('enquiry-receipt');
    if (!panel) return; // Older pages use the existing reference-only status.
    const canvas = document.getElementById('receipt-qr');
    const button = document.getElementById('save-enquiry-qr');
    const note = document.getElementById('receipt-note');
    document.getElementById('receipt-reference').textContent = reference;
    panel.hidden = false;
    canvas.hidden = true;
    button.hidden = true;
    note.textContent = 'You can also keep a screenshot or note your reference number.';

    try {
        const matrix = window.ScolEnquiryQR(reference);
        const scale = 8, quiet = 4, qrSize = (matrix.length + quiet * 2) * scale;
        const margin = 32;
        canvas.width = qrSize + margin * 2;
        canvas.height = qrSize + 112;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#252840';
        ctx.font = 'bold 19px Arial, sans-serif';
        ctx.fillText('Solutions Callout', canvas.width / 2, 29);
        ctx.font = '13px Arial, sans-serif';
        ctx.fillText('Enquiry reference', canvas.width / 2, 49);
        ctx.fillStyle = '#000';
        const qrY = 56;
        matrix.forEach((row, y) => row.forEach((on, x) => {
            if (on) ctx.fillRect(margin + (x + quiet) * scale, qrY + (y + quiet) * scale, scale, scale);
        }));
        ctx.fillStyle = '#252840';
        ctx.font = 'bold 17px monospace';
        ctx.fillText(reference, canvas.width / 2, qrY + qrSize + 20);
        ctx.font = '12px Arial, sans-serif';
        ctx.fillText('Keep this for follow-up', canvas.width / 2, qrY + qrSize + 40);
        canvas.setAttribute('aria-label', 'QR code containing enquiry reference ' + reference);
        canvas.hidden = false;
        button.hidden = false;
        button.onclick = () => {
            try {
                const link = document.createElement('a');
                link.download = 'Solutions-Callout-' + reference + '.png';
                link.href = canvas.toDataURL('image/png');
                document.body.appendChild(link);
                link.click();
                link.remove();
            } catch {
                note.textContent = 'Please take a screenshot of your receipt or note the reference number.';
            }
        };
    } catch {
        // The API has already accepted the enquiry; QR failure is not a submission failure.
        note.textContent = 'The QR receipt is unavailable. Please keep your reference number.';
    }
}

document.querySelectorAll('#quote-form, .scol-news').forEach(form => {
    const newsletter = form.classList.contains('scol-news');
    const status = form.querySelector('[role="status"]');
    const value = id => form.querySelector('#' + id).value.trim();

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (form.hasAttribute('aria-busy')) return;
        const data = newsletter ? { email: value('news-email'), consent: true } : {
            name: value('name'), email: value('reply-email'), phone: value('phone'), property: value('property'),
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
                status.textContent = 'Please check your email address, phone number and required fields.';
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
            if (!newsletter) showEnquiryReceipt(result.reference);
        } catch {
            status.textContent = 'We couldn’t confirm receipt. Please try again or call 07404 240 893.';
        } finally {
            form.removeAttribute('aria-busy');
        }
    });
});

