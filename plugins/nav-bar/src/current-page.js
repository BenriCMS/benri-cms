    (() => {
        const links = document.querySelectorAll('.navbar__menu-link, .navbar__submenu-link, .navbar__mobile-link, .navbar__mobile-sublink');
        const normalizePath = path => path.replace(/\/+$/, '') || '/';
        const updateCurrentPage = () => {
            let current = new URL(window.location.href);
            let linkBase = document.baseURI;
            const preview = current.pathname.startsWith('/api/preview/') || current.href === 'about:srcdoc';
            if (preview) {
                const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
                if (canonical) {
                    try {
                        const rendered = new URL(canonical, document.baseURI);
                        if (['http:', 'https:'].includes(rendered.protocol)) {
                            current = rendered;
                            linkBase = rendered.href;
                        }
                    } catch {}
                }
            }
            links.forEach(link => {
                const href = link.getAttribute('href');
                let matches = false;
                if (href && href.trim() && !href.trim().startsWith('#')) {
                    try {
                        const destination = new URL(href, linkBase);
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
