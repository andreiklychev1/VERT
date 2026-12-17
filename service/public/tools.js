const form = document.querySelector('#convert-form')
const picker = document.querySelector('#files')
const drop = document.querySelector('#drop-zone')
const list = document.querySelector('#file-list')
const status = document.querySelector('#status')
const submit = form.querySelector('button[type=submit]')
const download = document.querySelector('#download')
const accepted = new Set(form.dataset.input.split(','))
const maximum = Number(form.dataset.maxfiles)
const minimum = Number(form.dataset.minfiles)
const sizeLimit = Number(form.dataset.maxbytes)
const actionText = submit.textContent
let files = []
let busy = false
let url

function announce(message = '', error = false) {
  status.textContent = message
  status.classList.toggle('error', error)
}

function clearDownload() {
  if (url) URL.revokeObjectURL(url)
  url = null
  download.hidden = true
  download.removeAttribute('href')
}

function showFiles(focusIndex, focusLabel) {
  list.replaceChildren()
  list.hidden = !files.length
  files.forEach((file, index) => {
    const row = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = file.name
    name.title = file.name
    const buttons = document.createElement('div')
    for (const [label, symbol, disabled, callback] of [
      ['Выше', '↑', index === 0, () => move(index, index - 1, 'Выше')],
      ['Ниже', '↓', index === files.length - 1, () => move(index, index + 1, 'Ниже')],
      ['Убрать', '×', false, () => { files.splice(index, 1); clearDownload(); showFiles(Math.min(index, files.length - 1), 'Убрать') }],
    ]) {
      if (maximum === 1 && label !== 'Убрать') continue
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = symbol
      button.title = label
      button.setAttribute('aria-label', label + ' ' + file.name)
      button.disabled = busy || disabled
      button.addEventListener('click', callback)
      buttons.append(button)
    }
    row.append(name, buttons)
    list.append(row)
  })
  submit.disabled = busy || files.length < minimum
  picker.disabled = busy
  if (focusLabel) {
    const controls = list.children[focusIndex]?.querySelectorAll('button:enabled')
    const next = Array.from(controls ?? []).find((control) => control.title === focusLabel) ?? controls?.[0]
    ;(next ?? picker).focus()
  }
}

function move(from, to, label) {
  const [file] = files.splice(from, 1)
  files.splice(to, 0, file)
  clearDownload()
  showFiles(to, label)
}

function add(incoming) {
  if (busy) return
  const chosen = Array.from(incoming)
  if (!chosen.length) return
  if (chosen.some((file) => !accepted.has(file.name.split('.').pop().toLowerCase()))) {
    return announce('Выберите файлы в одном из указанных форматов.', true)
  }
  const next = maximum === 1 ? chosen : [...files, ...chosen]
  if (next.length > maximum) return announce('Максимум файлов за один раз: ' + maximum + '.', true)
  if (next.reduce((sum, file) => sum + file.size, 0) > sizeLimit) return announce('Общий размер файлов превышает 100 МБ.', true)
  files = next
  clearDownload()
  announce(files.length < minimum ? 'Добавьте ещё один PDF.' : '')
  showFiles()
}

picker.addEventListener('change', () => { add(picker.files); picker.value = '' })
drop.addEventListener('dragover', (event) => { event.preventDefault(); if (!busy) drop.classList.add('over') })
drop.addEventListener('dragleave', () => drop.classList.remove('over'))
drop.addEventListener('drop', (event) => {
  event.preventDefault()
  drop.classList.remove('over')
  add(event.dataTransfer.files)
})
form.querySelector('#ranges')?.addEventListener('input', clearDownload)
form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (busy || files.length < minimum) return
  const body = new FormData()
  for (const file of files) body.append('files', file)
  body.set('ranges', form.querySelector('#ranges')?.value ?? '')
  clearDownload()
  busy = true
  showFiles()
  submit.textContent = 'Обрабатываем…'
  announce('Обработка может занять до двух минут.')
  try {
    const response = await fetch('/api/' + form.dataset.action, { method: 'POST', body })
    if (!response.ok) {
      const problem = await response.json().catch(() => null)
      throw new Error(problem?.error || 'Сервис временно недоступен. Попробуйте позже.')
    }
    const result = await response.blob()
    url = URL.createObjectURL(result)
    const type = response.headers.get('x-result-extension')
    const base = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : '2hours-result'
    download.href = url
    download.download = base + '.' + type
    download.hidden = false
    announce('Готово. Результат можно скачать.')
    download.focus()
  } catch (error) {
    announce(error instanceof TypeError ? 'Связь с сервером прервалась. Попробуйте ещё раз.' : error.message, true)
  } finally {
    busy = false
    submit.textContent = actionText
    showFiles()
  }
})

