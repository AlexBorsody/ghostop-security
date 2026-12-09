for (const box of document.querySelectorAll('figure.copy-note')) {
  const content = box.querySelector('.copy-body');
  if (!content || !navigator.clipboard?.writeText) continue;

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Copy text';
  button.setAttribute('aria-label', 'Copy ' + box.querySelector('figcaption').textContent);
  const status = document.createElement('span');
  status.className = 'copy-status';
  status.setAttribute('role', 'status');
  button.addEventListener('click', async () => {
    const text = content.matches('ol')
      ? Array.from(content.children, (step, i) => (i + 1) + '. ' + step.innerText.trim()).join('\n')
      : content.innerText.trim();
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied.';
    } catch {
      status.textContent = 'Select the text above to copy it.';
    }
  });
  box.append(button, status);
}
