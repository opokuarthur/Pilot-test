// Search-as-you-type product box, used wherever someone picks a product from a long list.
// Typing filters the list (every word must match, names that start with the text come first);
// arrows move, Enter or a click picks, Escape closes.
//
//   const picker = createProductPicker({
//     input,                 // <input role="combobox">
//     list,                  // <ul class="combo-list" role="listbox" hidden>
//     getItems: () => [...], // products: { id, name, category, ... }
//     describe: (p) => '',   // small grey text on the right of each option (HTML-safe text)
//     isDisabled: (p) => false,
//     onChoose: (p) => {},   // after a product is picked
//     onClear: () => {},     // after the choice is dropped (the person typed again)
//   });
//   picker.value           -> id of the chosen product, or null
//   picker.selected        -> the chosen product, or null
//   picker.select(id)      -> pick a product in code
//   picker.clear()         -> empty the box
//   picker.refresh()       -> redraw after the items change
function createProductPicker({ input, list, getItems, describe = () => '', isDisabled = () => false, onChoose = () => {}, onClear = () => {} }) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const idPrefix = `${input.id || 'picker'}-option-`;
  let selectedId = null;
  let visible = [];
  let activeIndex = -1;

  function highlight(name, query) {
    const i = query ? name.toLowerCase().indexOf(query) : -1;
    if (i < 0) return esc(name);
    return esc(name.slice(0, i)) + `<mark>${esc(name.slice(i, i + query.length))}</mark>` + esc(name.slice(i + query.length));
  }

  function matching(text) {
    const items = getItems();
    const q = text.trim().toLowerCase();
    if (!q) return items.slice().sort((a, b) => a.name.localeCompare(b.name));
    const words = q.split(/\s+/);
    return items
      .filter((p) => {
        const hay = `${p.name} ${p.category || ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => {
        const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return as - bs || a.name.localeCompare(b.name);
      });
  }

  function render() {
    const query = input.value.trim().toLowerCase();
    visible = matching(input.value);
    if (activeIndex >= visible.length) activeIndex = visible.length - 1;
    if (activeIndex < 0) activeIndex = visible.findIndex((p) => !isDisabled(p));

    list.innerHTML = visible.length
      ? visible
        .map((p, i) => `
          <li class="combo-option${i === activeIndex ? ' active' : ''}" id="${idPrefix}${p.id}" role="option"
              data-index="${i}" aria-selected="${i === activeIndex}" ${isDisabled(p) ? 'aria-disabled="true"' : ''}>
            <span class="co-name">${highlight(p.name, query)}</span>
            <span class="co-meta">${describe(p)}</span>
          </li>`)
        .join('')
      : `<li class="combo-empty">No products match "${esc(input.value.trim())}".</li>`;

    const active = visible[activeIndex];
    if (active) {
      input.setAttribute('aria-activedescendant', `${idPrefix}${active.id}`);
      const el = document.getElementById(`${idPrefix}${active.id}`);
      if (el) el.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function open() {
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    render();
  }

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activeIndex = -1;
  }

  function choose(product) {
    if (!product || isDisabled(product)) return;
    selectedId = product.id;
    input.value = product.name;
    close();
    onChoose(product);
  }

  function moveActive(step) {
    if (!visible.length) return;
    let i = activeIndex;
    for (let tries = 0; tries < visible.length; tries++) {
      i = (i + step + visible.length) % visible.length;
      if (!isDisabled(visible[i])) break;
    }
    activeIndex = i;
    render();
  }

  input.addEventListener('input', () => {
    // typing again is a new search, so the earlier choice is dropped
    const had = selectedId !== null;
    selectedId = null;
    activeIndex = -1;
    open();
    if (had) onClear();
  });

  input.addEventListener('click', () => {
    if (list.hidden) open();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) open();
      else moveActive(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      if (!list.hidden) {
        e.preventDefault();
        choose(visible[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      if (!list.hidden) {
        e.preventDefault();
        close();
      }
    }
  });

  // mousedown (not click) so the choice happens before the box loses focus
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('.combo-option');
    if (!li) return;
    e.preventDefault();
    choose(visible[Number(li.dataset.index)]);
  });

  input.addEventListener('blur', () => {
    close();
    // left with a typed name that matches a product exactly: take it
    if (selectedId === null && input.value.trim()) {
      const exact = getItems().find((p) => p.name.toLowerCase() === input.value.trim().toLowerCase());
      if (exact && !isDisabled(exact)) {
        selectedId = exact.id;
        input.value = exact.name;
        onChoose(exact);
      }
    }
  });

  return {
    get value() {
      return selectedId;
    },
    get selected() {
      return getItems().find((p) => p.id === selectedId) || null;
    },
    select(id) {
      const product = getItems().find((p) => p.id === Number(id));
      if (product) {
        selectedId = product.id;
        input.value = product.name;
      }
    },
    clear() {
      selectedId = null;
      input.value = '';
      close();
    },
    refresh() {
      // the chosen product may have been deleted
      if (selectedId !== null && !getItems().some((p) => p.id === selectedId)) {
        selectedId = null;
        input.value = '';
        onClear();
      }
      if (!list.hidden) render();
    },
  };
}
