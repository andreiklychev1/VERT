const media = 'convert'
const pdf = 'pdf'
export const tools = {
  'mp4-to-mp3': { area: media, title: 'MP4 в MP3', description: 'Извлеките звук из видео MP4.', input: ['mp4', 'm4v'], output: 'mp3', family: 'Видео' },
  'wav-to-mp3': { area: media, title: 'WAV в MP3', description: 'Уменьшите размер аудиозаписи WAV.', input: ['wav'], output: 'mp3', family: 'Аудио' },
  'heic-to-jpg': { area: media, title: 'HEIC в JPG', description: 'Сделайте фотографию с iPhone совместимой с другими приложениями.', input: ['heic', 'heif'], output: 'jpg', family: 'Изображения' },
  'webp-to-png': { area: media, title: 'WebP в PNG', description: 'Сохраните изображение WebP в PNG с прозрачным фоном. Для анимации сохраняется первый кадр.', input: ['webp'], output: 'png', family: 'Изображения' },
  'mov-to-mp4': { area: media, title: 'MOV в MP4', description: 'Подготовьте видео MOV к просмотру и отправке в формате MP4.', input: ['mov'], output: 'mp4', family: 'Видео' },
  'flac-to-mp3': { area: media, title: 'FLAC в MP3', description: 'Преобразуйте аудио FLAC в компактный MP3.', input: ['flac'], output: 'mp3', family: 'Аудио' },
  'compress-pdf': { area: pdf, title: 'Сжать PDF', description: 'Уменьшите размер PDF с помощью оптимизации и сжатия изображений.', input: ['pdf'], output: 'pdf', family: 'Страницы' },
  'merge-pdf': { area: pdf, title: 'Объединить PDF', description: 'Соберите несколько PDF в один. Порядок файлов можно изменить перед объединением.', input: ['pdf'], output: 'pdf', family: 'Страницы', minimum: 2, multiple: true },
  'split-pdf': { area: pdf, title: 'Разделить PDF', description: 'Создайте отдельный PDF для каждого диапазона страниц. Результаты скачиваются одним ZIP-архивом.', input: ['pdf'], output: 'zip', family: 'Страницы' },
  'pdf-to-word': { area: pdf, title: 'PDF в Word', description: 'Перенесите текст и изображения в редактируемый DOCX. Точное расположение элементов может измениться. Для сканов требуется предварительное распознавание текста.', input: ['pdf'], output: 'docx', family: 'Форматы' },
  'word-to-pdf': { area: pdf, title: 'Word в PDF', description: 'Сохраните документ DOC или DOCX в PDF. Если шрифта нет на сервере, он будет заменён.', input: ['doc', 'docx'], output: 'pdf', family: 'Форматы' },
  'jpg-to-pdf': { area: pdf, title: 'JPG в PDF', description: 'Соберите фотографии в PDF. Каждое изображение станет отдельной страницей.', input: ['jpg', 'jpeg'], output: 'pdf', family: 'Форматы', multiple: true },
}
export const areas = {
  convert: { host: 'convert.2hours.online', title: 'Конвертер файлов', heading: 'Файлы в нужном формате', description: 'Преобразуйте видео, аудио и изображения. Выберите нужный формат, загрузите файл и скачайте результат.' },
  pdf: { host: 'pdf.2hours.online', title: 'Инструменты PDF', heading: 'Всё для работы с PDF', description: 'Сжимайте документы, объединяйте страницы и меняйте форматы PDF, Word и JPG.' },
}
export const MAX_BYTES = 100 * 1024 * 1024
export const MAX_FILES = 25
export const contentTypes = {
  mp3: 'audio/mpeg', jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4',
  pdf: 'application/pdf', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

