/* What a real browser has and the test browser (jsdom) lacks. */

let isWide = true

/** Lets a test choose between a computer and a phone. */
export function setWide(wide: boolean) {
  isWide = wide
}

window.matchMedia = (query) => Object.assign(new EventTarget(), {
  matches: isWide,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
})

window.scrollTo = () => {}

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
