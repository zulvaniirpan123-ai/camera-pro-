
import { Capacitor } from '@capacitor/core';
import { Media } from '@capacitor-community/media';

const $ = id => document.getElementById(id);

let stream = null;
let facing = 'environment';
let track = null;
let rec = null;
let chunks = [];
let timerMode = 0;
let flash = false;
let gridOn = true;
let mode = 'PHOTO';
let rotation = 0;

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  setTimeout(() => $('toast').classList.remove('show'), 3500);
}

// DATABASE INTERNAL CAMERA PRO

function db() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('CameraProDB', 1);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains('media')) {
        database.createObjectStore('media', {
          keyPath: 'id',
          autoIncrement: true
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function blobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(blob);
  });
}

// MENCARI ALBUM CAMERA PRO

async function cameraProAlbum() {
  if (Capacitor.getPlatform() !== 'android') {
    throw new Error('Fitur ini khusus APK Android');
  }

  const rootResult = await Media.getAlbumsPath();
  const root = String(rootResult.path || '').replace(/\/+$/, '');

  async function findAlbum() {
    const result = await Media.getAlbums();
    const albums = result.albums || [];

    return albums.find(album => {
      const identifier = String(album.identifier || '');

      return album.name === 'Camera Pro' &&
        identifier.startsWith(root);
    });
  }

  let album = await findAlbum();

  if (!album) {
    await Media.createAlbum({
      name: 'Camera Pro'
    });

    // Tunggu Android memperbarui daftar album.
    for (let i = 0; i < 8 && !album; i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      album = await findAlbum();
    }
  }

  if (!album || !album.identifier) {
    throw new Error('Album Camera Pro tidak ditemukan');
  }

  return album.identifier;
}

// SIMPAN FOTO / VIDEO KE GALERI ANDROID

async function saveToPhoneGallery(blob, type) {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Jalankan melalui APK Android');
  }

  if (!blob || blob.size === 0) {
    throw new Error('File media kosong');
  }

  const albumIdentifier = await cameraProAlbum();
  const data = await blobDataUrl(blob);

  // Plugin meminta nama file tanpa ekstensi.
  const fileName =
    'CameraPro_' +
    new Date().toISOString().replace(/[:.]/g, '-');

  const options = {
    path: data,
    albumIdentifier,
    fileName
  };

  let result;

  if (type === 'photo') {
    result = await Media.savePhoto(options);
  } else {
    result = await Media.saveVideo(options);
  }

  if (!result) {
    throw new Error('Android tidak mengonfirmasi penyimpanan');
  }

  return result;
}

// SIMPAN KE DATABASE INTERNAL DAN GALERI HP

async function save(blob, type) {
  let phoneSaved = false;
  let errorMessage = '';

  try {
    await saveToPhoneGallery(blob, type);
    phoneSaved = true;
  } catch (error) {
    console.error('Gallery error:', error);

    errorMessage =
      (error.code ? error.code + ': ' : '') +
      (error.message || String(error));
  }

  try {
    const database = await db();

    await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        'media',
        'readwrite'
      );

      transaction.objectStore('media').add({
        blob,
        type,
        date: Date.now(),
        phoneSaved
      });

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });

    await refresh();

  } catch (error) {
    console.error('Database error:', error);
    toast('Gagal menyimpan media internal');
    return false;
  }

  if (phoneSaved) {
    toast(
      type === 'photo'
        ? 'Foto berhasil masuk Galeri HP!'
        : 'Video berhasil masuk Galeri HP!'
    );
  } else {
    toast('Tersimpan internal. Galeri HP gagal: ' + errorMessage);
  }

  return phoneSaved;
}

// MEMBACA MEDIA INTERNAL

async function items() {
  const database = await db();

  return new Promise((resolve, reject) => {
    const request = database
      .transaction('media')
      .objectStore('media')
      .getAll();

    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

// MENAMPILKAN GALERI CAMERA PRO

async function refresh() {
  const all = await items();

  $('galleryCount').textContent = all.length;
  $('lastShot').textContent = all.length ? '▣' : '▧';

  const box = $('galleryItems');
  box.innerHTML = '';

  all.forEach(item => {
    const url = URL.createObjectURL(item.blob);

    const card = document.createElement('div');
    card.className = 'media-card';

    const media = document.createElement(
      item.type === 'video' ? 'video' : 'img'
    );

    media.src = url;

    if (item.type === 'video') {
      media.controls = true;
    }

    card.append(media);

    const date = document.createElement('small');

    date.textContent =
      new Date(item.date).toLocaleString('id-ID');

    const status = document.createElement('small');

    status.textContent = item.phoneSaved
      ? '✓ Tersimpan di Galeri HP'
      : 'Hanya tersimpan internal';

    const edit = document.createElement('button');

    edit.textContent =
      item.type === 'photo' ? 'EDIT FOTO' : 'VIDEO';

    edit.onclick = () => {
      if (item.type === 'photo') {
        editor(url);
      } else {
        toast('Video tersedia di galeri internal');
      }
    };

    const remove = document.createElement('button');

    remove.textContent = 'HAPUS';

    remove.onclick = async () => {
      const database = await db();
      const transaction = database.transaction(
        'media',
        'readwrite'
      );

      transaction.objectStore('media').delete(item.id);
      transaction.oncomplete = refresh;
    };

    card.append(status, date, edit, remove);
    box.append(card);
  });
}

// AKTIFKAN KAMERA

async function start() {
  try {
    stream?.getTracks().forEach(t => t.stop());

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    });

    $('preview').srcObject = stream;

    await $('preview').play();

    track = stream.getVideoTracks()[0];

    $('empty').classList.add('hidden');
    $('cameraState').textContent = 'LIVE';

    const settings = track.getSettings();
    const capabilities = track.getCapabilities?.() || {};

    $('resolution').textContent =
      (settings.width || 'AUTO') +
      '×' +
      (settings.height || 'AUTO');

    $('flashBtn').disabled = !capabilities.torch;
    $('exposure').disabled =
      !capabilities.exposureCompensation;

    $('zoom').max = capabilities.zoom?.max || 5;
    $('zoom').min = capabilities.zoom?.min || 1;

    toast('Kamera aktif');

  } catch (error) {
    toast('Kamera gagal: ' + error.message);
  }
}

$('startCamera').onclick = start;

$('switchBtn').onclick = () => {
  facing =
    facing === 'environment' ? 'user' : 'environment';

  start();
};

// FLASH

$('flashBtn').onclick = async () => {
  if (!track) return toast('Aktifkan kamera dahulu');

  flash = !flash;

  try {
    await track.applyConstraints({
      advanced: [{ torch: flash }]
    });

    $('flashBtn').classList.toggle('selected', flash);

    $('flashBtn').querySelector('small').textContent =
      'FLASH ' + (flash ? 'ON' : 'OFF');

  } catch (error) {
    flash = false;
    toast('Flash tidak didukung kamera ini');
  }
};

// TIMER

$('timerBtn').onclick = () => {
  timerMode =
    timerMode === 0 ? 3 :
    timerMode === 3 ? 5 :
    timerMode === 5 ? 10 : 0;

  $('timerBtn').classList.toggle('selected', !!timerMode);

  $('timerBtn').querySelector('small').textContent =
    timerMode ? 'TIMER ' + timerMode : 'TIMER';
};

// GRID

$('gridBtn').onclick = () => {
  gridOn = !gridOn;

  $('grid').classList.toggle('hidden', !gridOn);
  $('gridBtn').classList.toggle('selected', gridOn);
};

// ZOOM

function zoom(value) {
  $('zoom').value = value;

  $('zoomLabel').textContent =
    Number(value).toFixed(1) + '×';

  document.querySelectorAll('[data-zoom]').forEach(button => {
    button.classList.toggle(
      'active',
      Number(button.dataset.zoom) === Number(value)
    );
  });

  if (track) {
    try {
      track.applyConstraints({
        advanced: [{ zoom: Number(value) }]
      });
    } catch (error) {
      $('preview').style.transform = `scale(${value})`;
    }
  }
}

$('zoom').oninput = event => zoom(event.target.value);

document.querySelectorAll('[data-zoom]').forEach(button => {
  button.onclick = () => zoom(button.dataset.zoom);
});

// EXPOSURE

$('exposure').oninput = event => {
  $('exposureVal').textContent =
    Number(event.target.value).toFixed(1);

  track?.applyConstraints({
    advanced: [{
      exposureCompensation: Number(event.target.value)
    }]
  }).catch(() => {});
};

// FILTER DAN PENCERAHAN

function filter() {
  $('preview').style.filter =
    `${$('filter').value} ` +
    `brightness(${$('brightness').value}%) ` +
    `contrast(${$('contrast').value}%)`;
}

['filter', 'brightness', 'contrast'].forEach(id => {
  $(id).oninput = filter;
});

// RASIO

$('ratio').onchange = event => {
  $('preview').style.aspectRatio =
    event.target.value === 'full'
      ? 'auto'
      : event.target.value;
};

// MODE KAMERA

document.querySelectorAll('.mode').forEach(button => {
  button.onclick = () => {
    mode = button.dataset.mode;

    document.querySelectorAll('.mode').forEach(item => {
      item.classList.toggle('selected', item === button);
    });

    $('shutter').classList.toggle(
      'recording',
      mode === 'VIDEO'
    );

    toast('Mode ' + mode);
  };
});

// TIMER FOTO

async function timer() {
  if (!timerMode) return;

  let seconds = timerMode;

  toast('Foto dalam ' + seconds + ' detik');

  await new Promise(resolve => {
    const interval = setInterval(() => {
      seconds--;

      if (seconds <= 0) {
        clearInterval(interval);
        resolve();
      }
    }, 1000);
  });
}

// AMBIL FOTO

async function photo() {
  if (!stream) {
    await start();
    return;
  }

  await timer();

  const video = $('preview');
  const canvas = document.createElement('canvas');

  const context = canvas.getContext('2d');

  const scale =
    $('resolutionSelect').value === 'low' ? 0.55 :
    $('resolutionSelect').value === 'medium' ? 0.75 : 1;

  canvas.width = video.videoWidth * scale;
  canvas.height = video.videoHeight * scale;

  context.filter = getComputedStyle(video).filter;

  context.drawImage(
    video,
    0,
    0,
    canvas.width,
    canvas.height
  );

  canvas.toBlob(async blob => {
    if (blob) {
      await save(blob, 'photo');
    } else {
      toast('Gagal membuat foto');
    }
  }, 'image/jpeg', 0.94);
}

// FORMAT VIDEO YANG DIDUKUNG

function supportedVideoType() {
  const formats = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];

  return formats.find(format =>
    MediaRecorder.isTypeSupported(format)
  ) || '';
}

// MULAI REKAM VIDEO

async function recordStart() {
  if (!stream) {
    await start();
    return;
  }

  if (!window.MediaRecorder) {
    return toast('Perekaman tidak didukung');
  }

  try {
    chunks = [];

    const mimeType = supportedVideoType();

    rec = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined
    );

    rec.ondataavailable = event => {
      if (event.data.size) {
        chunks.push(event.data);
      }
    };

    rec.onstop = async () => {
      const blob = new Blob(chunks, {
        type: rec.mimeType || 'video/webm'
      });

      await save(blob, 'video');

      $('recordState').textContent = '● REC OFF';
      $('shutter').classList.remove('recording');
    };

    rec.start();

    $('recordState').textContent = '● REC ON';
    $('shutter').classList.add('recording');

    toast('Rekaman dimulai');

  } catch (error) {
    toast('Gagal merekam: ' + error.message);
  }
}

// TOMBOL SHUTTER

$('shutter').onclick = () => {
  if (mode === 'VIDEO') {
    if (rec?.state === 'recording') {
      rec.stop();
    } else {
      recordStart();
    }
  } else {
    photo();
  }
};

// GALERI

$('openGallery').onclick = () => {
  $('gallery').classList.remove('hidden');
  refresh();
};

$('lastShot').onclick = () => {
  $('openGallery').click();
};

$('closeGallery').onclick = () => {
  $('gallery').classList.add('hidden');
};

// EDITOR FOTO

function editor(url) {
  rotation = 0;

  $('editImage').src = url;

  ['editBright', 'editContrast', 'editSat'].forEach(id => {
    $(id).value = 100;
  });

  editApply();

  $('gallery').classList.add('hidden');
  $('editor').classList.remove('hidden');
}

function editApply() {
  $('editImage').style.filter =
    `brightness(${$('editBright').value}%) ` +
    `contrast(${$('editContrast').value}%) ` +
    `saturate(${$('editSat').value}%)`;

  $('editImage').style.transform =
    `rotate(${rotation}deg)`;
}

['editBright', 'editContrast', 'editSat'].forEach(id => {
  $(id).oninput = editApply;
});

$('rotate').onclick = () => {
  rotation = (rotation + 90) % 360;
  editApply();
};

$('closeEditor').onclick = () => {
  $('editor').classList.add('hidden');
};

// SIMPAN FOTO HASIL EDIT

$('saveEdit').onclick = async () => {
  const image = $('editImage');

  if (!image.complete || !image.naturalWidth) {
    return toast('Gambar belum siap');
  }

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  const width = image.naturalWidth;
  const height = image.naturalHeight;

  const swap = rotation % 180 !== 0;

  canvas.width = swap ? height : width;
  canvas.height = swap ? width : height;

  context.translate(
    canvas.width / 2,
    canvas.height / 2
  );

  context.rotate(rotation * Math.PI / 180);

  context.filter = $('editImage').style.filter;

  context.drawImage(
    image,
    -width / 2,
    -height / 2
  );

  canvas.toBlob(async blob => {
    if (!blob) return toast('Gagal membuat hasil edit');

    const saved = await save(blob, 'photo');

    if (saved) {
      $('editor').classList.add('hidden');
    }
  }, 'image/jpeg', 0.94);
};

// FOKUS SENTUH

$('preview').onclick = event => {
  const rect = event.currentTarget.getBoundingClientRect();
  const mark = $('focusMark');

  mark.style.left =
    (event.clientX - rect.left - 22) + 'px';

  mark.style.top =
    (event.clientY - rect.top - 22) + 'px';

  mark.style.display = 'block';

  setTimeout(() => {
    mark.style.display = 'none';
  }, 900);
};

// PENGATURAN

const panel = $('settingsPanel');

$('settingsBtn').onclick = () => {
  panel.classList.add('open');
};

$('closeSettings').onclick = () => {
  panel.classList.remove('open');
};

$('flashPanel').onclick = () => $('flashBtn').click();
$('gridPanel').onclick = () => $('gridBtn').click();
$('timerPanel').onclick = () => $('timerBtn').click();
$('switchPanel').onclick = () => $('switchBtn').click();

// BERSIHKAN KAMERA

window.addEventListener('beforeunload', () => {
  stream?.getTracks().forEach(track => track.stop());
});

// MULAI

refresh().catch(error => {
  console.error('Gallery initialization:', error);
});
