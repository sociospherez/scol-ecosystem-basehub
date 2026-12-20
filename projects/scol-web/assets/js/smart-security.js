document.getElementById('year').textContent=new Date().getFullYear();
document.querySelectorAll('[data-service], [data-property]').forEach(function(link){link.addEventListener('click',function(){if(link.dataset.service)document.getElementById('service').value=link.dataset.service;if(link.dataset.property)document.getElementById('property').value=link.dataset.property;});});
document.getElementById('quote-form').addEventListener('submit',function(e){e.preventDefault();const val=id=>document.getElementById(id).value.trim();const message='Hello Solutions Callout,\n\nI would like to discuss a property security or connectivity enquiry.\n\nName: '+val('name')+'\nProperty: '+val('property')+'\nService: '+val('service')+'\nPostcode: '+val('postcode')+'\nDetails: '+(val('details')||'Not provided')+'\n\nThank you.';const uri='mailto:info@solutionscallout.co.uk?subject='+encodeURIComponent('Smart Security & Connectivity enquiry')+'&body='+encodeURIComponent(message);document.getElementById('quote-status').textContent='Your email draft is ready. If your email app does not open, contact us directly using the email address shown.';window.location.href=uri;});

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
        unsure: ['Understand suitable options before choosing or purchasing equipment.', 'Multiple services / not sure']
    };
    const existingLabels = {none:'Starting from scratch',working:'Existing working system',faulty:'Equipment with problems',unknown:'Existing setup not known'};
    const scopeLabels = {small:'One or two areas',medium:'Several areas',large:'Whole property or multiple sites',unknown:'Scope not yet known'};
    const goalLabels = {security:'Peace of mind',remote:'Remote access',network:'Reliable connectivity',smart:'Everyday smart technology',support:'Repair or improve equipment',unsure:'Exploring options'};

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
        const specific = goals.filter(goal => goal !== 'unsure');
        const benefits = (specific.length ? specific : ['unsure']).map(goal => descriptions[goal][0]);
        const services = [...new Set(specific.map(goal => descriptions[goal][1]))];
        if (existing === 'faulty' && !services.includes('Maintenance and support')) services.push('Maintenance and support');
        const service = services.length === 1 ? services[0] : 'Multiple services / not sure';
        let duration, note;
        if (scope === 'large' || scope === 'unknown' || existing === 'unknown' || specific.length === 0) {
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
        if (kind === 'Business' || kind === 'Managed property') prep.push('Identify the person responsible for approvals, access and any applicable site requirements.');
        return {kind, goals:goals.map(goal=>goalLabels[goal]),existing:existingLabels[existing],scope:scopeLabels[scope],benefits,service,duration,note,prep};
    }
    function list(id, items) {
        const ul = byId(id);
        ul.replaceChildren(...items.map(text => {const li=document.createElement('li');li.textContent=text;return li;}));
    }
    function showPlan() {
        plan = makePlan();
        byId('assessment-summary').textContent = plan.kind + ' · ' + plan.existing + ' · ' + plan.scope;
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
        const summary = ['My preliminary assessment:', 'Priorities: ' + plan.goals.join(', '), 'Current setup: ' + plan.existing, 'Scope: ' + plan.scope, 'Indicative on-site time: ' + plan.duration + ' (to be confirmed after assessment).'].join('\n');
        const existing = lastInserted ? details.value.replace(lastInserted, '').trim() : details.value.trim();
        details.value = existing ? existing + '\n\n' + summary : summary;
        lastInserted = summary;
        byId('quote').scrollIntoView({block:'start'});
        byId('name').focus({preventScroll:true});
    });
    showStep(0, false);
})();
