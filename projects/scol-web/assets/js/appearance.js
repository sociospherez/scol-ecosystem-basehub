(() => {
    const root = document.documentElement;
    let mode = 'auto';
    try { mode = localStorage.getItem('scol-theme') || 'auto'; } catch {}
    if (!['auto', 'light', 'dark'].includes(mode)) mode = 'auto';

    function update() {
        const hour = new Date().getHours();
        root.dataset.theme = mode === 'auto' ? (hour < 7 || hour >= 19 ? 'dark' : 'light') : mode;
    }
    update();
    setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    document.addEventListener('DOMContentLoaded', () => {
        const select = document.querySelector('.appearance select');
        select.value = mode;
        select.addEventListener('change', () => {
            mode = select.value;
            update();
            try { localStorage.setItem('scol-theme', mode); } catch {}
        });
        const control = document.querySelector('.scene-control');
        if (!control) return;
        control.addEventListener('click', () => {
            const paused = control.closest('.security-hero').classList.toggle('paused');
            control.setAttribute('aria-label', paused ? 'Resume background slideshow' : 'Pause background slideshow');
            control.querySelector('i').className = paused ? 'bi bi-play' : 'bi bi-pause';
        });
    });
})();
