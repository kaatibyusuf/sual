// Copies text to the clipboard. Resolves true only if it really copied.
// Tries the modern API first (needs https and a user gesture), then the
// old execCommand route, which covers some in-app browsers and webviews.
export async function copyText(text) {
  if (!text) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to the legacy route */ }

  let box
  try {
    box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.top = '0'
    box.style.left = '0'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.focus()
    box.select()
    box.setSelectionRange(0, text.length) // iOS needs the explicit range
    return document.execCommand('copy') === true
  } catch {
    return false
  } finally {
    if (box && box.parentNode) box.parentNode.removeChild(box)
  }
}
