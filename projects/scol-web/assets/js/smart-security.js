document.getElementById('year').textContent=new Date().getFullYear();
document.querySelectorAll('[data-service], [data-property]').forEach(function(link){link.addEventListener('click',function(){if(link.dataset.service)document.getElementById('service').value=link.dataset.service;if(link.dataset.property)document.getElementById('property').value=link.dataset.property;});});
(function () {
    'use strict';
    const form = document.getElementById('assessment-form');
    if (!form) return;
    const byId = id => document.getElementById(id);
    const steps = Array.from(form.querySelectorAll('.assessment-step'));
    const result = byId('assessment-result');
    const next = byId('assessment-next');
    let step = 0, plan = null, lastInserted = '';
    const selected = name => Array.from(form.querySelectorAll('input[name="' + name + '"]:checked')).map(input => input.value);
    const descriptions = {
        security: ['Check entrances and relevant areas with suitable camera coverage.', 'CCTV and surveillance'],
        remote: ['Access compatible devices remotely when connectivity and security settings allow.', 'Smart property technology'],
        network: ['Improve network coverage and reliability for connected devices.', 'Networking and connectivity'],
        smart: ['Simplify everyday use with compatible connected property devices.', 'Smart property technology'],
        support: ['Identify faults, recover usable equipment and plan appropriate upgrades.', 'Maintenance and support'],
        pets: ['Check on pets remotely through compatible indoor devices; two-way audio may be available.', 'Smart property technology'],
        family: ['Stay connected with appropriate, privacy-conscious indoor monitoring; not a substitute for supervision.', 'Smart property technology'],
        vehicle: ['Explore driveway camera coverage or connected parking-mode equipment, subject to vehicle compatibility, power and mobile connectivity.', 'CCTV and surveillance'],
        independent: ['Explore consent-based connected devices and alerts, not a substitute for care or emergency services.', 'Smart property technology'],
        outdoor: ['Monitor gardens, garages or outbuildings with suitable outdoor equipment and connectivity.', 'CCTV and surveillance'],
        doorstep: ['See visitors and parcel deliveries with compatible doorbell or entrance cameras.', 'Smart property technology'],
        unsure: ['Understand suitable options before choosing or purchasing equipment.', 'Multiple services / not sure']
    };
    const existingLabels = {none:'Starting from scratch',working:'Existing working system',faulty:'Equipment with problems',unknown:'Existing setup not known'};
    const scopeLabels = {small:'One or two areas',medium:'Several areas',large:'Whole property or multiple sites',unknown:'Scope not yet known'};
    const goalLabels = {security:'Peace of mind',remote:'Remote access',network:'Reliable connectivity',smart:'Everyday smart technology',support:'Repair or improve equipment',pets:'Pet monitoring',family:'Family monitoring',vehicle:'Vehicle and driveway security',independent:'Independent living technology',outdoor:'Garden and garage security',doorstep:'Doorstep monitoring',unsure:'Exploring options'};

    function showStep(index, focus) {
        step = index;
        result.hidden = true;
        form.hidden = false;
        steps.forEach((item, i) => { item.hidden = i !== step; });
        byId('assessment-back').hidden = step === 0;
        byId('assessment-error').hidden = true;
        byId('assessment-progress').value = step + 1;
        byId('assessment-progress-label').textContent = 'Question ' + (step + 1) + ' of ' + steps.length;
        next.textContent = step === steps.length - 1 ? 'See my plan →' : 'Continue →';
        if (focus) steps[step].querySelector('legend').focus({preventScroll:true});
    }
    function makePlan() {
        const kind = selected('kind')[0], goals = selected('goal'), existing = selected('existing')[0], scope = selected('scope')[0];
        const urgency = byId('assessment-urgency').value;
        const specific = goals.filter(goal => goal !== 'unsure');
        const benefits = (specific.length ? specific : ['unsure']).map(goal => descriptions[goal][0]);
        const services = [...new Set(specific.map(goal => descriptions[goal][1]))];
        if (existing === 'faulty' && !services.includes('Maintenance and support')) services.push('Maintenance and support');
        const service = services.length === 1 ? services[0] : 'Multiple services / not sure';
        let duration, note;
        if (specific.includes('vehicle')) {
            duration = 'Discuss the setup first';
            note = 'Driveway cameras and in-vehicle systems have different requirements. We can discuss suitable options, including specialist fitting where needed, before estimating time.';
        } else if (scope === 'large' || scope === 'unknown' || existing === 'unknown' || specific.length === 0) {
            duration = 'Site assessment first';
            note = 'The extent of work is not yet clear. A visit or initial discussion helps establish a realistic installation timeframe.';
        } else if (existing === 'faulty') {
            duration = 'Diagnosis first';
            note = 'A fault-finding visit may be enough; repairs can require additional time or replacement parts.';
        } else if (scope === 'medium' || services.length > 1) {
            duration = 'Around 1–2 working days';
            note = 'A planning allowance for a straightforward multi-device installation, once the design and equipment are agreed.';
        } else {
            duration = 'Around half to one working day';
            note = 'A planning allowance for a straightforward small installation with suitable access, power and network connections.';
        }
        const prep = [
            'Identify what you want to improve and the areas that matter most.',
            'Confirm access, the property owner’s permission where required, and suitable working times.',
            'Check existing power and internet availability; let us know about any restrictions on cabling or drilling.'
        ];
        if (existing !== 'none') prep.push('Find existing equipment details if available; do not share passwords or access codes in an enquiry.');
        if (specific.includes('security') || specific.includes('remote') || specific.includes('smart')) prep.push('Consider privacy and who should have access to recordings or connected devices.');
        if (specific.some(goal => ['pets','family','independent','doorstep','outdoor','vehicle'].includes(goal))) prep.push('Review privacy, camera placement and who can access the system; use monitoring only with appropriate consent and safeguards.');
        if (specific.includes('vehicle')) prep.push('Tell us whether you want driveway coverage or a connected vehicle camera. Vehicle fitting requires compatibility and power checks; availability will be confirmed.');
        if (kind === 'Business' || kind === 'Managed property') prep.push('Identify the person responsible for approvals, access and any applicable site requirements.');
        return {kind, goals:goals.map(goal=>goalLabels[goal]),existing:existingLabels[existing],scope:scopeLabels[scope],urgency,benefits,service,duration,note,prep};
    }
    function list(id, items) {
        const ul = byId(id);
        ul.replaceChildren(...items.map(text => {const li=document.createElement('li');li.textContent=text;return li;}));
    }
    function showPlan() {
        plan = makePlan();
        byId('assessment-summary').textContent = plan.kind + ' · ' + plan.existing + ' · ' + plan.scope + (plan.urgency ? ' · ' + plan.urgency : '');
        list('assessment-benefits', plan.benefits);
        byId('assessment-duration').textContent = plan.duration;
        byId('assessment-duration-note').textContent = plan.note;
        list('assessment-prep', plan.prep);
        form.hidden = true;
        result.hidden = false;
        byId('assessment-result-title').focus({preventScroll:true});
        if (byId('assessment-result-title').getBoundingClientRect().top < 90) result.scrollIntoView({block:'start'});
    }
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!steps[step].querySelector('input:checked')) {
            byId('assessment-error').hidden = false;
            steps[step].querySelector('input').focus();
            return;
        }
        if (step === steps.length - 1) showPlan(); else showStep(step + 1, true);
    });
    form.addEventListener('change', function () {byId('assessment-error').hidden = true;});
    byId('assessment-back').addEventListener('click', () => showStep(step - 1, true));
    byId('assessment-edit').addEventListener('click', () => showStep(0, true));
    byId('assessment-reset').addEventListener('click', () => {form.reset();plan=null;showStep(0,true);});
    document.querySelectorAll('[data-assessment-kind]').forEach(link => link.addEventListener('click', () => {
        form.reset();
        plan = null;
        form.querySelectorAll('input[name="kind"]').forEach(input => {input.checked = input.value === link.dataset.assessmentKind;});
        form.querySelectorAll('input[name="goal"]').forEach(input => {input.checked = input.value === link.dataset.assessmentGoal;});
        showStep(0, true);
    }));
    byId('assessment-enquire').addEventListener('click', function () {
        if (!plan) return;
        byId('property').value = plan.kind;
        byId('service').value = plan.service;
        const details = byId('details');
        const summary = ['My preliminary assessment:', 'Priorities: ' + plan.goals.join(', '), 'Current setup: ' + plan.existing, 'Scope: ' + plan.scope, 'Appointment preference: ' + (plan.urgency || 'No preference yet'), 'Indicative on-site time: ' + plan.duration + ' (to be confirmed after assessment).'].join('\n');
        const existing = lastInserted ? details.value.replace(lastInserted, '').trim() : details.value.trim();
        details.value = existing ? existing + '\n\n' + summary : summary;
        lastInserted = summary;
        byId('quote').scrollIntoView({block:'start'});
        byId('name').focus({preventScroll:true});
    });
    showStep(0, false);
})();

let shareTimer;
document.getElementById('share-page').addEventListener('click', async function () {
    const url = location.origin + location.pathname;
    const status = document.getElementById('share-status');
    if (navigator.share) {
        try {
            await navigator.share({ title: document.title, url });
            return;
        } catch (error) {
            if (error.name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        status.textContent = 'Link copied';
        clearTimeout(shareTimer);
        shareTimer = setTimeout(() => { status.textContent = ''; }, 2400);
    } catch {
        window.prompt('Copy this link', url);
    }
});

// UK-local request windows. The countdown is not a claim of actual availability.
(function () {
    const status = document.getElementById('same-day-status');
    const countdown = document.getElementById('same-day-countdown');
    const call = document.getElementById('same-day-call');
    if (!status || !countdown || !call) return;
    const ukClock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit',
        second: '2-digit', hourCycle: 'h23'
    });
    const start = 8 * 3600, regularEnd = 11 * 3600, extendedEnd = 13 * 3600;
    function duration(seconds) {
        const minutes = Math.max(1, Math.ceil(seconds / 60));
        const hours = Math.floor(minutes / 60);
        return (hours ? hours + 'h ' : '') + (minutes % 60) + 'm';
    }
    function update() {
        const parts = Object.fromEntries(ukClock.formatToParts(new Date()).map(p => [p.type, p.value]));
        const now = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
        let message, remaining = '', action;
        if (now < start) {
            message = 'Same-day requests from 8am (UK time).';
            remaining = 'Opens in ' + duration(start - now);
            action = 'Call from 8am';
        } else if (now < regularEnd) {
            message = 'Call to request a same-day visit.';
            remaining = 'Main request window: ' + duration(regularEnd - now) + ' left';
            action = 'Call to request';
        } else if (now < extendedEnd) {
            message = 'Late requests: call to check availability.';
            remaining = 'Extended window: ' + duration(extendedEnd - now) + ' left';
            action = 'Call to check';
        } else {
            message = 'Same-day request window closed.';
            action = 'Call about next availability';
        }
        if (status.textContent !== message) status.textContent = message;
        countdown.hidden = !remaining;
        if (countdown.textContent !== remaining) countdown.textContent = remaining;
        const actionText = call.lastChild;
        if (actionText.nodeType === 3 && actionText.textContent.trim() !== action) actionText.textContent = ' ' + action;
    }
    update();
    setInterval(update, 1000);
})();
