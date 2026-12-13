    (() => {
        const links = document.querySelectorAll('.navbar__menu-link, .navbar__submenu-link, .navbar__mobile-link, .navbar__mobile-sublink');
        const normalizePath = path => path.replace(/\/+$/, '') || '/';
        const updateCurrentPage = () => {
            const current = new URL(window.location.href);
            links.forEach(link => {
                const href = link.getAttribute('href');
                let matches = false;
                if (href && href.trim() && !href.trim().startsWith('#')) {
                    try {
                        const destination = new URL(href, document.baseURI);
                        matches = ['http:', 'https:'].includes(destination.protocol)
                            && destination.origin === current.origin
                            && normalizePath(destination.pathname) === normalizePath(current.pathname)
                            && !destination.hash;
                    } catch {}
                }
                if (matches) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
            });
        };
        updateCurrentPage();
        window.addEventListener('popstate', updateCurrentPage);
        window.addEventListener('hashchange', updateCurrentPage);
    })();
