<?php include_once 'config.php'; ?>
<!DOCTYPE html>
<html lang="<?php echo $languages[$current_lang]['hreflang']; ?>"<?php echo $current_lang === 'ar' ? ' dir="rtl"' : ''; ?>>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <!-- Escaped: two page titles carry an ampersand ("Vision & Mission",
         "Leadership & Team") and a bare & is not valid here. -->
    <title><?php
        echo htmlspecialchars($brand_name . ' - ' . ($page_title ?? $site_tagline), ENT_QUOTES, 'UTF-8');
    ?></title>

    <!-- Canonical: / and /home both serve the home page, and the .php paths
         still resolve, so name one address per page for search engines. -->
    <link rel="canonical" href="<?php
        $canon = ($current_page ?? '') === 'home' ? '/' : '/' . ($current_page ?? '');
        echo htmlspecialchars($canon, ENT_QUOTES, 'UTF-8');
    ?>">

    <!-- Meta SEO -->
    <meta name="description" content="<?php
        echo htmlspecialchars($meta_description ?? '', ENT_QUOTES, 'UTF-8');
    ?>">
    <!-- Favicons: square crops of the S mark. The full wordmark is 780x320 and
         browsers squashed it into an illegible 16px square. -->
    <link rel="icon" href="<?php echo asset_url('images/safelinelogo/favicon.ico'); ?>" sizes="any">
    <link rel="icon" type="image/png" sizes="32x32" href="<?php echo asset_url('images/safelinelogo/favicon-32.png'); ?>">
    <link rel="icon" type="image/png" sizes="48x48" href="<?php echo asset_url('images/safelinelogo/favicon-48.png'); ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?php echo asset_url('images/safelinelogo/apple-touch-icon.png'); ?>">
    <meta name="theme-color" content="#001832">

    <!-- Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com/">
    <link rel="preconnect" href="https://fonts.gstatic.com/" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..800;1,9..40,400&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">

    <!-- Vendor CSS -->
    <link rel="stylesheet" href="assets/vendors/bootstrap/css/bootstrap.min.css">
    <link rel="stylesheet" href="assets/vendors/bootstrap-select/bootstrap-select.min.css">
    <link rel="stylesheet" href="assets/vendors/animate/animate.min.css">
    <link rel="stylesheet" href="assets/vendors/fontawesome/css/all.min.css">
    <link rel="stylesheet" href="assets/vendors/jquery-magnific-popup/jquery.magnific-popup.css">
    <link rel="stylesheet" href="assets/vendors/cityride-icons/style.css">
    <link rel="stylesheet" href="assets/vendors/owl-carousel/css/owl.carousel.min.css">
    <link rel="stylesheet" href="assets/vendors/owl-carousel/css/owl.theme.default.min.css">

    <!-- Design System & Styles -->
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/parts/variables.css'); ?>">
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/cityride.min.css'); ?>">
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/safeline-polish.css'); ?>">
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/safeline-theme.css'); ?>">
<?php if (($current_page ?? '') === 'taxi'): ?>
    <!-- taxi-only vendors: the fleet page uses range sliders and a tiny-slider
         carousel that no other page needs. -->
    <link rel="stylesheet" href="assets/vendors/jquery-ui/jquery-ui.css">
    <link rel="stylesheet" href="assets/vendors/jarallax/jarallax.css">
    <link rel="stylesheet" href="assets/vendors/nouislider/nouislider.min.css">
    <link rel="stylesheet" href="assets/vendors/nouislider/nouislider.pips.css">
    <link rel="stylesheet" href="assets/vendors/tiny-slider/tiny-slider.css">
<?php endif; ?>
    <!-- Intercity/car-rental card grids and booking modals - shared by
         index.php, intercity-trips.php and car-rental.php. -->
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/safeline-booking.css'); ?>">
    <!-- Premium layer, loaded last (scoped under body.sl-ui) -->
    <link rel="stylesheet" href="<?php echo asset_url('assets/css/safeline-premium.css'); ?>">
    <script>
        // Theme before first paint, so a saved choice never flashes. Dark is
        // the default; light only when the visitor picks it (safeline-premium.js).
        (function () {
            var theme = 'dark';
            try { theme = localStorage.getItem('safeline-theme') === 'light' ? 'light' : 'dark'; } catch (e) {}
            document.documentElement.setAttribute('data-theme', theme);
        })();

        // Every load (refresh, language switch, old-page redirect) opens at the
        // hero: no restored scroll position, no #section jump. ?lang= is
        // dropped from the address too - the cookie already remembers it.
        (function () {
            if ('scrollRestoration' in history) { history.scrollRestoration = 'manual'; }
            var url = new URL(window.location.href);
            if (url.hash || url.searchParams.has('lang')) {
                url.hash = '';
                url.searchParams.delete('lang');
                history.replaceState(null, '', url.pathname + url.search);
            }
            function toTop() { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
            toTop();
            window.addEventListener('DOMContentLoaded', toTop);
            window.addEventListener('load', toTop);
            window.addEventListener('pageshow', function (e) { if (e.persisted) { toTop(); } });
        })();
    </script>
    <script>
        // Single source for every SafeLine API call any page makes - see
        // includes/config.php ($safeline_api_base). Defined here (head) so it
        // exists before any page-specific script that needs it runs.
        const SAFELINE_API_BASE = <?php echo json_encode($safeline_api_base); ?>;
        // Lets external .js files reference the support number without each
        // one needing to be a .php file just to interpolate it.
        const SAFELINE_CONTACT_PHONE = <?php echo json_encode($contact_phone); ?>;
        // The site's current language, so API calls (e.g. intercity booking)
        // can tell the backend which language to send SMS/confirmations in -
        // the Accept-Language header reflects the browser/OS locale, not this
        // site's own language switch, so it can't be relied on for that.
        const SAFELINE_LANG = <?php echo json_encode($current_lang); ?>;
        // Dynamically-built content (assets/js/home-intercity.js,
        // home-car-rental.js) can't go through t()/te() since it never runs
        // server-side - only the 'ic_'/'car_rental_' subsets of the
        // dictionary are sent down, not the whole site, to keep this small.
        // jsT() mirrors t()'s {placeholder} substitution.
        const SAFELINE_I18N = <?php
            echo json_encode(array_filter(
                $GLOBALS['__safeline_strings'],
                fn($key) => str_starts_with($key, 'ic_') || str_starts_with($key, 'car_rental_'),
                ARRAY_FILTER_USE_KEY
            ));
        ?>;
        function jsT(key, params) {
            var text = SAFELINE_I18N[key] || key;
            for (var name in (params || {})) {
                text = text.split('{' + name + '}').join(params[name]);
            }
            return text;
        }
    </script>
    <!-- Shared by every booking form (home-intercity.js, home-car-rental.js) -->
    <script src="<?php echo asset_url('assets/js/safeline-phone-validation.js'); ?>"></script>
</head>

<body class="custom-cursor sl-ui page-<?php echo htmlspecialchars($current_page ?? 'default', ENT_QUOTES, 'UTF-8'); ?>">

    <div class="custom-cursor__cursor"></div>
    <div class="custom-cursor__cursor-two"></div>

    <div class="page-wrapper">

        <!-- TOPBAR -->
        <div class="topbar">
            <div class="container-fluid">
                <div class="topbar__inner">
                    <ul class="list-unstyled topbar__info">
                        <li>
                            <span class="topbar__info__icon"><i class="icon-paper-plane"></i></span>
                            <a href="mailto:<?php echo $contact_email; ?>"><?php echo $contact_email; ?></a>
                        </li>
                        <li>
                            <span class="topbar__info__icon topbar__info__icon--location"><i class="icon-maps-and-flags"></i></span>
                            <a href="<?php echo $contact_maps_url; ?>" target="_blank" rel="noopener"><?php echo $contact_address; ?></a>
                        </li>
                    </ul>

                    <div class="topbar__actions">
                        <a class="topbar__phone" href="tel:<?php echo str_replace(' ', '', $contact_phone); ?>">
                            <span class="topbar__phone__icon"><i class="fas fa-phone-alt"></i></span>
                            <span class="topbar__phone__label"><?php te('topbar_call_us'); ?></span>
                            <strong class="topbar__phone__number"><?php echo $contact_phone; ?></strong>
                        </a>

                        <?php if (count($languages) > 1): ?>
                        <div class="lang-switch" id="lang-switch">
                            <button type="button" class="lang-switch__toggle" id="lang-switch-toggle"
                                    aria-haspopup="listbox" aria-expanded="false" aria-label="<?php te('topbar_choose_language'); ?>">
                                <span class="lang-switch__flag"><?php echo $languages[$current_lang]['flag']; ?></span>
                                <span class="lang-switch__current" data-lang-label><?php echo $current_lang_name; ?></span>
                                <i class="fas fa-chevron-down lang-switch__caret" aria-hidden="true"></i>
                            </button>
                            <ul class="lang-switch__menu" role="listbox" aria-labelledby="lang-switch-toggle" hidden>
                                <?php foreach ($languages as $code => $lang): ?>
                                    <li role="option"
                                        data-lang="<?php echo $code; ?>"
                                        aria-selected="<?php echo $code === $current_lang ? 'true' : 'false'; ?>"
                                        tabindex="-1">
                                        <span class="lang-switch__flag"><?php echo $lang['flag']; ?></span>
                                        <span class="lang-switch__name"><?php echo $lang['name']; ?></span>
                                    </li>
                                <?php endforeach; ?>
                            </ul>
                        </div>
                        <?php else: ?>
                        <!-- Only one language configured - a static label instead
                             of a dropdown with nothing to switch to. -->
                        <div class="lang-switch lang-switch--static" aria-hidden="false">
                            <span class="lang-switch__flag"><?php echo $languages[$current_lang]['flag']; ?></span>
                            <span class="lang-switch__current"><?php echo $current_lang_name; ?></span>
                        </div>
                        <?php endif; ?>
                    </div>
                </div>
            </div>
        </div>

        <!-- HEADER -->
        <header class="main-header sticky-header sticky-header--normal">
            <div class="container-fluid">
                <div class="main-header__inner">

                    <!-- Logo -->
                    <div class="main-header__logo logo-retina">
                        <a href="/">
                            <!-- White-ink logo on the dark header, dark-ink logo in light
                                 mode; safeline-premium.css shows one of the two. -->
                            <img class="logo-ink logo-ink--light" src="images/safelinelogo/safelinelogo-light.png" alt="<?php echo $brand_name; ?>" width="120" height="120">
                            <img class="logo-ink logo-ink--dark" src="images/safelinelogo/safelinelogo.png" alt="" aria-hidden="true" width="120" height="120">
                        </a>
                    </div>

                    <!-- Navigation -->
                    <nav class="main-header__nav main-menu">
                        <ul class="main-menu__list">
                            <?php foreach ($nav_items as $name => $item): ?>
                                <?php
                                    $is_dropdown = is_array($item);
                                    $link        = $is_dropdown ? $item['url'] : $item;
                                    $children    = $is_dropdown ? ($item['children'] ?? []) : [];
                                    $has_children = !empty($children);
                                    // Links are now clean paths ("/", "/about"), so the home
                                    // link no longer carries a filename to match on.
                                    $link_name   = trim(pathinfo($link, PATHINFO_FILENAME));
                                    $is_current  = ($link_name !== '' && ($current_page ?? '') === $link_name)
                                                || ($link === '/' && in_array(($current_page ?? ''), ['home', 'index'], true));
                                    // Also mark active if any child is the current page
                                    if ($has_children) {
                                        foreach ($children as $c_link) {
                                            if (($current_page ?? '') === pathinfo($c_link, PATHINFO_FILENAME)) {
                                                $is_current = true;
                                            }
                                        }
                                    }
                                ?>
                                <li class="<?php echo $is_current ? 'current' : ''; ?> <?php echo $has_children ? 'dropdown' : ''; ?>">
                                    <a href="<?php echo $link; ?>"><?php echo $name; ?><?php if ($has_children): ?><i class="fas fa-chevron-down main-menu__caret" aria-hidden="true"></i><?php endif; ?></a>
                                    <?php if ($has_children): ?>
                                        <ul>
                                            <?php foreach ($children as $child_name => $child_link): ?>
                                                <li class="<?php echo (($current_page ?? '') === pathinfo($child_link, PATHINFO_FILENAME)) ? 'current' : ''; ?>">
                                                    <a href="<?php echo $child_link; ?>"><?php echo $child_name; ?></a>
                                                </li>
                                            <?php endforeach; ?>
                                        </ul>
                                    <?php endif; ?>
                                </li>
                            <?php endforeach; ?>
                        </ul>
                    </nav>

                    <!-- Mobile Toggle -->
                    <div class="mobile-nav__btn mobile-nav__toggler">
                        <span></span><span></span><span></span>
                    </div>

                    <!-- Right Actions -->
                    <div class="main-header__right__inner">
                        <!-- Light / dark switch (wired in safeline-premium.js) -->
                        <button type="button" class="hp-theme-toggle"
                                data-label-light="<?php te('theme_to_light'); ?>"
                                data-label-dark="<?php te('theme_to_dark'); ?>"
                                aria-label="<?php te('theme_to_light'); ?>" title="<?php te('theme_to_light'); ?>">
                            <i class="fas fa-sun hp-theme-toggle__sun" aria-hidden="true"></i>
                            <i class="fas fa-moon hp-theme-toggle__moon" aria-hidden="true"></i>
                        </button>
                        <div class="main-header__btn-box">
                            <a href="#car-rental" class="main-header__btn main-header__btn--secondary cityride-btn cityride-btn--border">
                                <span><?php te('nav_rent_car'); ?></span>
                            </a>
                            <a href="<?php echo in_array($current_page ?? '', ['home', 'intercity-trips'], true) ? '#intercity' : $primary_cta_link; ?>" class="js-ride-cta main-header__btn cityride-btn cityride-btn--primary">
                                <span><?php echo $primary_cta_text; ?></span>
                            </a>
                        </div>
                    </div>

                </div>
            </div>
        </header>
