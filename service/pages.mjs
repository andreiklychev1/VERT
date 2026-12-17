import { areas, MAX_BYTES, MAX_FILES, tools } from './tools.mjs'

const brand = '2часа'
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char])
const icons = {
  upload:'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  file:'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6',
  arrow:'M4 12h15m-5-5 5 5-5 5',
  audio:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
  video:'M3 5h18v14H3zM10 9l5 3-5 3z',
  image:'M3 4h18v16H3zM3 17l5-5 4 4 3-5 6 6M16 8h.1',
}
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const familyIcon = { 'Аудио': 'audio', 'Видео': 'video', 'Изображения': 'image' }

export function link(area, route, local) {
  const part = route ? '/' + route : ''
  return local ? (area === 'pdf' ? '/pdf' : '') + (part || '/') : 'https://' + areas[area].host + (part || '/')
}

export function page({ area, slug, local, missing }) {
  const product = areas[area]
  const tool = tools[slug]
  const title = missing ? 'Страница не найдена' : tool?.title ?? product.title
  const heading = missing ? title : tool?.title ?? product.heading
  const description = missing ? 'Выберите инструмент из каталога.' : tool?.description ?? product.description
  const alternate = area === 'pdf' ? 'convert' : 'pdf'
  const audio = tool?.output === 'mp3'
  const themeColor = area === 'pdf' ? '#ffffff' : audio ? '#aac8dc' : '#17323d'
  const cards = Object.entries(tools).filter(([id, item]) => item.area === area && id !== slug)
    .map(([id, item]) => {
      const kind = familyIcon[item.family] ?? 'file'
      return `<a class="tool-card" href="${link(area, id, local)}">
      <span class="tool-icon" data-kind="${kind}">${icon(kind)}</span>
      <span><strong>${item.title}</strong><small>${item.family}</small></span>${icon('arrow')}
    </a>`
    }).join('')
  const form = tool ? `<section class="work" aria-label="Обработка файлов">
    <form id="convert-form" data-action="${slug}" data-input="${tool.input.join(',')}" data-maxfiles="${tool.multiple ? MAX_FILES : 1}" data-minfiles="${tool.minimum ?? 1}" data-maxbytes="${MAX_BYTES}">
      <label id="drop-zone" class="drop" for="files">
        <span class="drop-icon">${icon('upload')}</span>
        <strong>${tool.multiple ? 'Выберите или перетащите файлы' : 'Выберите или перетащите файл'}</strong>
        <span>${tool.input.join(', ').toUpperCase()} · до 100 МБ${tool.multiple ? ' суммарно' : ''}</span>
      </label>
      <input id="files" class="sr" type="file" accept="${tool.input.map((ext) => '.' + ext).join(',')}" ${tool.multiple ? 'multiple' : ''}>
      <ol id="file-list" class="file-list" hidden aria-label="Файлы для обработки"></ol>
      ${slug === 'split-pdf' ? '<label class="ranges">Диапазоны страниц <input id="ranges" maxlength="400" placeholder="Например, 1–3, 5, 8–10"><small>Оставьте поле пустым, чтобы сохранить каждую страницу отдельно.</small></label>' : ''}
      <div class="form-actions"><span>Файлы обрабатываются на сервере и удаляются после обработки.</span><button type="submit" disabled>${area === 'pdf' ? 'Обработать' : 'Конвертировать'}</button></div>
      <p id="status" role="status" aria-live="polite"></p>
      <a id="download" class="download" hidden>Скачать результат ${icon('arrow')}</a>
    </form>
  </section>` : ''
  return `<!doctype html>
<html lang="ru" data-product="${area}" data-page="${missing ? 'not-found' : tool ? 'tool' : 'catalog'}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} — ${brand}</title>
<meta name="description" content="${escape(description)}">${missing ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${link(area, slug, false)}">`}
<meta name="theme-color" content="${themeColor}">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="website"><meta property="og:site_name" content="${brand}"><meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${escape(title)} — ${brand}"><meta property="og:description" content="${escape(description)}">${missing ? '' : `<meta property="og:url" content="${link(area, slug, false)}">`}
<meta property="og:image" content="https://${product.host}/og/${tool ? slug : area}.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${escape(title)} — ${brand}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/assets/brand-fonts.css"><link rel="stylesheet" href="/assets/tools.css">
${tool ? '<script type="module" src="/assets/tools.js"></script>' : ''}
</head>
<body${audio ? ' class="audio-page"' : ''}>
<div class="scenery" aria-hidden="true"><i></i><i></i><i></i></div>
<header class="masthead"><div class="shell mast-inner">
<a class="brand" href="${link(area, '', local)}">${brand}</a>
<nav aria-label="Сервисы">
<a aria-current="page" href="${link(area, '', local)}">${area === 'pdf' ? 'PDF' : 'Конвертер'}</a>
<a href="${link(alternate, '', local)}">${alternate === 'pdf' ? 'PDF' : 'Конвертер'}</a>
<a href="https://2hours.online/">Основной продукт ${icon('arrow')}</a>
</nav></div></header>
<main class="shell">
<section class="island hero" aria-labelledby="page-title">
<div class="intro">
<p class="eyebrow">${tool ? `<a href="${link(area, '', local)}">${product.title}</a><span> / </span>${tool.family}` : product.title}</p>
<h1 id="page-title">${escape(heading)}</h1><p class="lead">${escape(description)}</p>
</div>
${form}
</section>
<section class="island catalog" aria-label="Каталог инструментов">
<div class="section-title"><h2>${tool ? 'Другие инструменты' : 'Выберите инструмент'}</h2>${area === 'convert' ? '<a href="/all-formats/">Все форматы в браузере →</a>' : ''}</div>
<div class="grid">${cards}</div></section>
</main>
<footer><div class="shell foot-inner">Инструменты «2часа»</div></footer>
</body></html>`
}

