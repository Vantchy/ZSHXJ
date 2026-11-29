// The seal is anchored to the real map marker, so it follows a pan or resize.
export function mountActiveStoryLocators(host, markers) {
  if (!host || !Array.isArray(markers)) return 0;
  const buttons = Array.from(host.querySelectorAll('.map-camera-scene .scene-gate'));
  let attached = 0;
  for (const marker of markers) {
    if (!marker.currentLocator) continue;
    const button = buttons.find(node => node.dataset?.markerId === marker.id ||
      node.getAttribute?.('data-marker-id') === marker.id);
    const dot = button?.querySelector?.('.scene-gate__dot');
    if (!dot || dot.querySelector('.story-location-ornament')) continue;
    const seal = document.createElement('span');
    seal.className = 'story-location-ornament';
    seal.textContent = '今';
    seal.setAttribute('aria-hidden','true');
    dot.append(seal);
    button.classList.add('has-story-location-ornament');
    button.setAttribute('aria-current', 'location');
    attached += 1;
  }
  return attached;
}
