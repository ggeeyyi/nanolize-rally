// A film can fly continuously between windows on the full frame. Once the motion
// ends, draw the selected window from its original pixels at the size of the stage.
// The parent still handles clipping, so a divider drag never needs a new image.
export function detailLayer(kinds) {
  let current = [];
  return (key, hosts, flight = 0) => {
    for (const image of current) {
      image.remove();
      if (!image.complete) image.removeAttribute('src');
    }
    current = [];
    if (!key) return;

    const settled = flight ? new Promise(resolve => setTimeout(resolve, flight)) : Promise.resolve();
    const batch = kinds.map(kind => {
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.decoding = 'async';
      image.dataset.detail = key;
      image.src = 'media/details/' + key + '-' + kind + '.webp?v=1';
      return image;
    });
    current = batch;
    // Swap all comparison layers in the same paint, even on a slow connection.
    Promise.all([settled, ...batch.map(image => image.decode())]).then(() => {
      if (current !== batch) return;
      batch.forEach((image, i) => {
        // The lossless crop includes a partial last row. Clip it to its 16:9 window.
        image.style.height = (100 * image.naturalHeight * 16 / (image.naturalWidth * 9)) + '%';
        hosts[i].firstElementChild.after(image);
      });
    }).catch(() => { /* Keep the overview on every layer if a crop cannot load. */ });
  };
}
