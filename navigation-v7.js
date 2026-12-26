/* A mobile shortcut bar over the existing authorized sidebar. No RPCs,
   duplicated permissions, data-tab handlers or changes to business logic. */
(() => {
  const main = document.getElementById('main');
  const sidebar = document.getElementById('main-sidebar');
  const menu = document.getElementById('mobile-menu-toggle');
  if (!main || !sidebar || !menu) return;
  const nav = document.createElement('nav');
  nav.className = 'v7-bottom-nav';
  nav.setAttribute('aria-label','Atalhos de navegação');
  nav.hidden = true;
  const shortcuts = [
    ['home','Início'],['routes','Rotas'],['sac','SAC'],['protocols','Canhotos'],['operational-summary','Resumo']
  ].map(([tab,label]) => {
    const source = sidebar.querySelector('[data-tab="'+tab+'"]');
    if (!source) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label',source.title || label);
    const icon = source.querySelector('svg');
    if(icon) button.append(icon.cloneNode(true));
    const span = document.createElement('span');
    span.textContent = label;
    button.append(span);
    const permitted = () => !main.classList.contains('hidden') && !source.disabled && !source.classList.contains('hidden');
    button.addEventListener('click',() => {if(permitted()) source.click();});
    nav.append(button);
    return {button,source,permitted};
  }).filter(Boolean);
  const more = document.createElement('button');
  more.type = 'button';
  more.setAttribute('aria-label','Todos os módulos');
  more.setAttribute('aria-controls','main-sidebar');
  const moreIcon = document.createElement('span');
  moreIcon.textContent = '☰';
  moreIcon.setAttribute('aria-hidden','true');
  moreIcon.style.fontSize = '21px';
  const moreLabel = document.createElement('span');
  moreLabel.textContent = 'Menu';
  more.append(moreIcon,moreLabel);
  more.addEventListener('click',() => { if(!main.classList.contains('hidden')) menu.click(); });
  nav.append(more);
  document.body.append(nav);
  const sync = () => {
    nav.hidden = main.classList.contains('hidden');
    let active = false;
    for(const {button,source,permitted} of shortcuts) {
      button.hidden = !permitted();
      const current = !button.hidden && source.classList.contains('active');
      if(current) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
      active ||= current;
    }
    if(!active && !nav.hidden) more.setAttribute('aria-current','page');
    else more.removeAttribute('aria-current');
    more.setAttribute('aria-expanded',menu.getAttribute('aria-expanded') || 'false');
  };
  const observer = new MutationObserver(sync);
  observer.observe(main,{attributes:true,attributeFilter:['class']});
  observer.observe(sidebar,{subtree:true,attributes:true,attributeFilter:['class','disabled']});
  observer.observe(menu,{attributes:true,attributeFilter:['aria-expanded']});
  sync();
})();
