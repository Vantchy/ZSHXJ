export function roomTestElement(el) {
  let ownText=el.textContent || '';
  Object.defineProperty(el,'textContent',{configurable:true,get(){return ownText+this.children.map(c=>c.textContent||'').join('');},set(value){ownText=value??'';this.children=[];}});
  const classes=()=>new Set((el.className || '').split(/\s+/).filter(Boolean));
  const update=(tokens)=>{el.className=[...tokens].join(' ');};
  el.classList={
    contains:name=>classes().has(name),
    add:(...names)=>{const tokens=classes();names.forEach(n=>tokens.add(n));update(tokens);},
    remove:(...names)=>{const tokens=classes();names.forEach(n=>tokens.delete(n));update(tokens);},
    toggle:(name,force)=>{const tokens=classes();const enabled=force===undefined?!tokens.has(name):Boolean(force);if(enabled)tokens.add(name);else tokens.delete(name);update(tokens);return enabled;},
  };
  const append=el.append.bind(el);
  el.append=(...nodes)=>{
    for(const node of nodes){
      const old=node.parentNode || node.parent;
      if(old?.children) old.children=old.children.filter(child=>child!==node);
      node.parentNode=el;
    }
    append(...nodes);
  };
  el.remove ??= ()=>{
    const old=el.parentNode || el.parent;
    if(old?.children)old.children=old.children.filter(child=>child!==el);
    el.parentNode=null;el.parent=null;
  };
  el.dataset ??= {};
  el.getAttribute ??= name=>el.attributes?.[name] ?? null;
  return el;
}
