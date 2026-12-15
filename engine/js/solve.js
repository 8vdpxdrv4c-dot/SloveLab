(() => {
  const $ = id => document.getElementById(id);
  const form = $('solve');
  const question = $('question');
  const status = $('status');
  const preview = $('preview').querySelector('img');
  let image = '', busy = false, quota, encoding = false;

  function message(text, error = false) {
    status.classList.toggle('error', error);
    status.textContent = text;
  }

  function update() {
    $('count').textContent = question.value.length + ' 字';
    $('left').textContent = quota?.remaining ?? '–';
    $('generate').disabled = busy || encoding || !quota?.available || quota.remaining < 1;
    $('generate').textContent = busy ? '正在生成…' : '生成讲解';
    for (const control of form.querySelectorAll('button:not(#generate), textarea')) {
      control.disabled = busy || encoding;
    }
    form.setAttribute('aria-busy', String(busy || encoding));
    if (!busy && !encoding && !status.textContent && quota) {
      if (!quota.available) message('在线解题暂未开通，请稍后再试。', true);
      else if (!quota.remaining) message(quota.pending ? '该 IP 的讲解正在生成，请稍后刷新。' :
        '本 IP 的两次机会已用完。解题技能内测中，稍后开放。');
    }
  }

  async function refresh() {
    try {
      const response = await fetch(form.action, { cache: 'no-store' });
      if (!response.ok) throw Error();
      quota = await response.json();
    } catch {
      message('暂时无法读取剩余次数，请刷新页面重试。', true);
    }
    update();
  }

  function resetResult() {
    $('result').hidden = true;
    $('link').hidden = true;
    message('');
    update();
  }

  function removeImage() {
    image = '';
    preview.removeAttribute('src');
    $('preview').hidden = true;
    resetResult();
  }

  // Re-encode at a readable size, without the original file name or EXIF metadata.
  async function select(file) {
    if (!file || busy || encoding) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size > 20 * 1024 ** 2) {
      message('请选择一张不超过 20 MB 的照片或截图。', true);
      return;
    }
    encoding = true;
    resetResult();
    const url = URL.createObjectURL(file);
    try {
      const source = new Image();
      source.src = url;
      await source.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 2000 / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL('image/jpeg', .9);
      if (data.length > 3900000) data = canvas.toDataURL('image/jpeg', .72);
      if (!data.startsWith('data:image/jpeg;') || data.length > 3900000) throw Error();
      preview.src = image = data;
      $('preview').hidden = false;
    } catch {
      message('无法读取这张图，请裁剪题目区域或换用 JPG、PNG 截图。', true);
    } finally {
      URL.revokeObjectURL(url);
      encoding = false;
      update();
    }
  }

  $('shoot').onclick = () => $('camera').click();
  $('choose').onclick = () => $('files').click();
  for (const id of ['camera', 'files']) {
    $(id).onchange = event => {
      select(event.target.files[0]);
      event.target.value = '';
    };
  }
  $('remove').onclick = removeImage;
  form.onreset = () => {
    question.value = '';
    removeImage();
    question.focus();
  };
  question.oninput = resetResult;
  document.addEventListener('paste', event => {
    const file = [...event.clipboardData.files].find(f => f.type.startsWith('image/'));
    if (file) { event.preventDefault(); select(file); }
  });
  document.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    form.classList.add('dragging');
  });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) form.classList.remove('dragging');
  });
  document.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    form.classList.remove('dragging');
    select(event.dataTransfer.files[0]);
  });
  question.onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if ($('generate').disabled) return;
    const text = question.value.trim();
    if (!image && !text) {
      message('请先拍照、选择图片或输入一道题。', true);
      question.focus();
      return;
    }
    busy = true;
    resetResult();
    message(image ? '正在识别题目并制作动画讲解，请稍候…' : '正在解题并制作动画讲解，请稍候…');
    try {
      const response = await fetch(form.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, image }),
      });
      const data = await response.json();
      if (!response.ok) {
        message(data.error || '生成失败，请稍后重试。', true);
        return;
      }
      $('title').textContent = data.title;
      $('stem').textContent = data.question;
      $('open').href = data.url;
      $('in-catalog').href = data.catalog;
      $('link').value = $('open').href;
      $('result').hidden = false;
      message('讲解已生成，题库已收录这道题。');
      $('result').scrollIntoView({ block: 'nearest' });
    } catch {
      message('连接中断，未收到讲解链接。请先查看剩余次数。', true);
    } finally {
      busy = false;
      await refresh();
    }
  };
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('link').value);
      message('讲解链接已复制。');
    } catch {
      $('link').hidden = false;
      $('link').select();
      message('请复制下方链接。');
    }
  };
  window.addEventListener('pageshow', refresh);
})();
