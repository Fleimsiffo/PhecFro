/* Lightweight interaction layer for the static GitHub mirror.
   Opens the header / repository dropdown menus that GitHub's React bundles
   normally provide. */
(function () {
  'use strict';
  if (window.__ghInit) return;
  window.__ghInit = true;

  var openMenu = null;
  var openControl = null;

  function closeMenu() {
    if (openMenu && openMenu.parentNode) openMenu.parentNode.removeChild(openMenu);
    if (openControl) openControl.setAttribute('aria-expanded', 'false');
    openMenu = null;
    openControl = null;
  }

  function menuItemsFor(label) {
    label = (label || '').toLowerCase();
    if (label.indexOf('products') !== -1) {
      return ['GitHub Copilot', 'GitHub Models', 'Actions', 'Codespaces', 'Issues', 'Code review', 'Security', 'Pricing', 'View all features'];
    }
    if (label.indexOf('developers') !== -1) {
      return ['Documentation', 'GitHub Skills', 'API', 'GitHub CLI', 'GitHub Discussions', 'Community'];
    }
    if (label.indexOf('business') !== -1) {
      return ['Enterprise', 'Teams', 'Startups', 'Education', 'Solutions', 'Resources'];
    }
    if (label.indexOf('resources') !== -1) {
      return ['Topics', 'AI', 'DevOps', 'Security', 'Open Source', 'Blog', 'Customer stories'];
    }
    if (label.indexOf('master') !== -1 || label.indexOf('branch') !== -1) {
      return ['master', 'main', 'develop', 'View all branches'];
    }
    if (label === 'code' || label.indexOf('code') === 0) {
      return ['Clone', 'HTTPS', 'SSH', 'GitHub CLI', 'Open with GitHub Desktop', 'Download ZIP'];
    }
    if (label.indexOf('more') !== -1) {
      return ['Actions', 'Projects', 'Security', 'Insights', 'Settings'];
    }
    return ['Menu item'];
  }

  function makeMenu(anchor, label) {
    var items = menuItemsFor(label);
    var menu = document.createElement('div');
    menu.className = 'gh-dyn-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', label);
    menu.style.cssText =
      'position:absolute;z-index:99999;display:block;background:#ffffff;color:#1f2328;' +
      'border:1px solid #d1d9e0;border-radius:12px;box-shadow:0 8px 24px rgba(31,35,40,0.15);' +
      'padding:6px;min-width:230px;max-width:320px;font:400 14px/20px "Mona Sans VF",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
    items.forEach(function (t) {
      var a = document.createElement('a');
      a.href = '#';
      a.setAttribute('role', 'menuitem');
      a.textContent = t;
      a.style.cssText = 'display:block;padding:8px 12px;border-radius:6px;color:#1f2328;text-decoration:none;white-space:nowrap;';
      a.addEventListener('mouseenter', function () { a.style.background = '#f6f8fa'; });
      a.addEventListener('mouseleave', function () { a.style.background = 'transparent'; });
      a.addEventListener('click', function (ev) { ev.preventDefault(); });
      menu.appendChild(a);
    });
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect();
    var top = r.bottom + window.scrollY + 6;
    var left = r.left + window.scrollX;
    var w = menu.offsetWidth || 240;
    if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
    menu.style.top = Math.round(top) + 'px';
    menu.style.left = Math.round(left) + 'px';
    return menu;
  }

  function makeMobileDialog(anchor) {
    var dlg = document.createElement('div');
    dlg.className = 'gh-dyn-menu gh-dyn-dialog';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-label', 'Navigation Menu');
    dlg.setAttribute('aria-modal', 'true');
    dlg.style.cssText =
      'position:fixed;z-index:99999;display:block;top:0;left:0;right:0;bottom:0;background:#ffffff;color:#1f2328;' +
      'padding:20px;overflow:auto;font:400 16px/24px "Mona Sans VF",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
    var title = document.createElement('h2');
    title.textContent = 'Navigation Menu';
    title.style.cssText = 'font-size:20px;font-weight:600;margin:0 0 16px;';
    dlg.appendChild(title);
    var list = document.createElement('ul');
    list.setAttribute('role', 'menu');
    list.style.cssText = 'list-style:none;margin:0;padding:0;';
    ['Products', 'Developers', 'Businesses', 'Resources', 'Pricing', 'Sign in', 'Sign up'].forEach(function (t) {
      var li = document.createElement('li');
      li.setAttribute('role', 'none');
      var a = document.createElement('a');
      a.href = '#';
      a.setAttribute('role', 'menuitem');
      a.textContent = t;
      a.style.cssText = 'display:block;padding:12px 8px;border-bottom:1px solid #d1d9e0;color:#1f2328;text-decoration:none;font-weight:600;';
      a.addEventListener('click', function (ev) { ev.preventDefault(); });
      li.appendChild(a);
      list.appendChild(li);
    });
    dlg.appendChild(list);
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.setAttribute('aria-label', 'Close');
    close.style.cssText = 'margin-top:16px;padding:8px 16px;border:1px solid #d1d9e0;border-radius:6px;background:#f6f8fa;font:inherit;';
    close.addEventListener('click', closeMenu);
    dlg.appendChild(close);
    document.body.appendChild(dlg);
    return dlg;
  }

  function labelOf(el) {
    var aria = el.getAttribute('aria-label') || '';
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    var data = '';
    var c = el.querySelector('[data-content]');
    if (c) data = c.getAttribute('data-content') || '';
    return (aria + ' ' + txt + ' ' + data).trim();
  }

  function findControl(target) {
    if (!target || !target.closest) return null;
    return target.closest('button, summary, a, [role="button"]');
  }

  document.addEventListener('click', function (e) {
    var el = findControl(e.target);
    if (!el) {
      if (openMenu && !openMenu.contains(e.target)) closeMenu();
      return;
    }
    var label = labelOf(el);
    var low = label.toLowerCase();
    var isNav = /\b(products|developers|businesses|resources)\b/.test(low) &&
      (el.closest('header, nav, [role="banner"]') || low === 'products' || low === 'developers' || low === 'businesses' || low === 'resources');
    var isToggle = low.indexOf('toggle navigation') !== -1 || low.indexOf('toggle menu') !== -1;
    var isMore = low.indexOf('more items') !== -1 || low === 'more' || low.indexOf('more items') !== -1;
    var isBranch = /^master\b/.test(low) || low.indexOf('master') === 0 || (el.closest('[data-hotkey], .gh-dyn-branch') && low.indexOf('master') !== -1);
    var isCode = low === 'code' || low === 'code ' || (el.tagName === 'SUMMARY' && low.indexOf('code') === 0) || /^code\b/.test(low) && el.closest('.file-navigation, .d-flex.flex-wrap, [data-testid="repo-header"]');
    if (!(isNav || isToggle || isMore || isBranch || isCode)) {
      if (openMenu && !openMenu.contains(e.target)) closeMenu();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (openControl === el) { closeMenu(); return; }
    closeMenu();
    openControl = el;
    el.setAttribute('aria-expanded', 'true');
    if (isToggle) {
      openMenu = makeMobileDialog(el);
    } else {
      openMenu = makeMenu(el, label);
    }
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });
})();
