import gsap from 'gsap';
import { WEDDING_DATA, buildWeddingIcs } from '../data/wedding';

export interface SavedRsvp {
  name: string;
  attendance: 'yes' | 'no';
  guests: string;
  message: string;
  savedAt: string;
}

export class DialogController {
  private readonly detailsDialog: HTMLDialogElement;
  private readonly travelDialog: HTMLDialogElement;
  private readonly rsvpDialog: HTMLDialogElement;
  private readonly eventsList: HTMLElement;
  private readonly saveDateBtn: HTMLButtonElement;
  private readonly openTravelFromDetailsBtn: HTMLButtonElement;
  private readonly openRsvpFromDetailsBtn: HTMLButtonElement;
  private readonly openDetailsFromTravelBtn: HTMLButtonElement;
  private readonly openRsvpFromTravelBtn: HTMLButtonElement;
  private readonly rsvpForm: HTMLFormElement;
  private readonly guestField: HTMLElement;
  private readonly guestSelect: HTMLSelectElement;
  private readonly attendanceSelect: HTMLSelectElement;
  private readonly rsvpStatus: HTMLElement;
  private readonly reducedMotion: boolean;
  private readonly prefillGuestName: string | null;
  private lastTrigger: HTMLElement | null = null;

  constructor(reducedMotion: boolean, prefillGuestName: string | null = null) {
    this.reducedMotion = reducedMotion;
    this.prefillGuestName = prefillGuestName;
    this.detailsDialog = this.mustGet<HTMLDialogElement>('#wedding-details');
    this.travelDialog = this.mustGet<HTMLDialogElement>('#travel-dialog');
    this.rsvpDialog = this.mustGet<HTMLDialogElement>('#rsvp-dialog');
    this.eventsList = this.mustGet<HTMLElement>('#events-list');
    this.saveDateBtn = this.mustGet<HTMLButtonElement>('#save-date');
    this.openTravelFromDetailsBtn = this.mustGet<HTMLButtonElement>('#details-to-travel');
    this.openRsvpFromDetailsBtn = this.mustGet<HTMLButtonElement>('#details-to-rsvp');
    this.openDetailsFromTravelBtn = this.mustGet<HTMLButtonElement>('#travel-to-details');
    this.openRsvpFromTravelBtn = this.mustGet<HTMLButtonElement>('#travel-to-rsvp');
    this.rsvpForm = this.mustGet<HTMLFormElement>('#rsvp-form');
    this.guestField = this.mustGet<HTMLElement>('#guest-field');
    this.guestSelect = this.mustGet<HTMLSelectElement>('select[name="guests"]', this.rsvpForm);
    this.attendanceSelect = this.mustGet<HTMLSelectElement>('select[name="attendance"]', this.rsvpForm);
    this.rsvpStatus = this.mustGet<HTMLElement>('#rsvp-status');

    this.renderEvents();
    this.bindEvents();
    this.hydrateRsvp();
  }

  openDetails(trigger?: HTMLElement): void {
    this.lastTrigger = trigger ?? (document.activeElement as HTMLElement | null);
    this.showDialog(this.detailsDialog);
  }

  openTravel(trigger?: HTMLElement): void {
    this.lastTrigger = trigger ?? (document.activeElement as HTMLElement | null);
    this.showDialog(this.travelDialog);
  }

  openRsvp(trigger?: HTMLElement): void {
    this.lastTrigger = trigger ?? (document.activeElement as HTMLElement | null);
    this.hydrateRsvp();
    this.showDialog(this.rsvpDialog);
  }

  private showDialog(dialog: HTMLDialogElement): void {
    if (dialog.open) return;
    document.body.classList.add('modal-open');
    dialog.showModal();

    if (!this.reducedMotion) {
      const panel = dialog.querySelector<HTMLElement>('.dialog-panel');
      if (panel) {
        gsap.fromTo(
          panel,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.36, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }
  }

  private closeDialog(dialog: HTMLDialogElement): void {
    if (!dialog.open) return;
    dialog.close();
    if (!this.detailsDialog.open && !this.travelDialog.open && !this.rsvpDialog.open) {
      document.body.classList.remove('modal-open');
      this.lastTrigger?.focus?.();
    }
  }

  private renderEvents(): void {
    this.eventsList.innerHTML = WEDDING_DATA.events
      .map(
        (ev) => `
      <article class="event-row">
        <div class="event-meta">
          <span class="event-index">${ev.indexLabel}</span>
          <span class="event-time">${ev.dateTimeLabel}</span>
        </div>
        <div class="event-body">
          <p class="event-poetic">${ev.poeticTitle}</p>
          <h3 class="event-title">${ev.title}</h3>
          <p class="event-venue">${ev.venue}</p>
          <p class="event-note">${ev.note}</p>
        </div>
      </article>`,
      )
      .join('');
  }

  private bindEvents(): void {
    for (const dialog of [this.detailsDialog, this.travelDialog, this.rsvpDialog]) {
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) {
          this.closeDialog(dialog);
        }
      });

      dialog.addEventListener('close', () => {
        if (!this.detailsDialog.open && !this.travelDialog.open && !this.rsvpDialog.open) {
          document.body.classList.remove('modal-open');
        }
      });

      const closeBtn = dialog.querySelector<HTMLButtonElement>('.dialog-close');
      closeBtn?.addEventListener('click', () => this.closeDialog(dialog));
    }

    this.saveDateBtn.addEventListener('click', () => {
      const ics = buildWeddingIcs();
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Rohit-and-Srushti-Rameswaram.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    this.openTravelFromDetailsBtn.addEventListener('click', () => {
      this.detailsDialog.close();
      this.showDialog(this.travelDialog);
    });

    this.openRsvpFromDetailsBtn.addEventListener('click', () => {
      this.detailsDialog.close();
      this.showDialog(this.rsvpDialog);
    });

    this.openDetailsFromTravelBtn.addEventListener('click', () => {
      this.travelDialog.close();
      this.showDialog(this.detailsDialog);
    });

    this.openRsvpFromTravelBtn.addEventListener('click', () => {
      this.travelDialog.close();
      this.showDialog(this.rsvpDialog);
    });

    this.attendanceSelect.addEventListener('change', () => {
      this.syncGuestVisibility();
    });

    this.rsvpForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSubmit();
    });
  }

  private syncGuestVisibility(): void {
    const declining = this.attendanceSelect.value === 'no';
    this.guestField.hidden = declining;
    this.guestSelect.disabled = declining;
  }

  private handleSubmit(): void {
    const nameInput = this.mustGet<HTMLInputElement>('input[name="name"]', this.rsvpForm);
    const messageInput = this.mustGet<HTMLTextAreaElement>('textarea[name="message"]', this.rsvpForm);

    const trimmedName = nameInput.value.trim();
    if (!trimmedName) {
      nameInput.setCustomValidity('Please enter your name.');
      nameInput.reportValidity();
      return;
    }
    nameInput.setCustomValidity('');

    const attendance = this.attendanceSelect.value === 'no' ? 'no' : 'yes';
    const payload: SavedRsvp = {
      name: trimmedName,
      attendance,
      guests: attendance === 'yes' ? this.guestSelect.value : '0',
      message: messageInput.value.trim(),
      savedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(WEDDING_DATA.rsvpStorageKey, JSON.stringify(payload));
      this.rsvpStatus.textContent =
        attendance === 'yes'
          ? `Saved locally for ${payload.name} (${payload.guests} ${payload.guests === '1' ? 'guest' : 'guests'}). Preview only — nothing was sent.`
          : `Saved locally for ${payload.name}. Thank you for your warm wishes — preview only.`;
      this.rsvpStatus.hidden = false;
    } catch {
      this.rsvpStatus.textContent = 'Could not access browser storage in this mode.';
      this.rsvpStatus.hidden = false;
    }
  }

  private hydrateRsvp(): void {
    this.rsvpStatus.hidden = true;
    try {
      const raw = localStorage.getItem(WEDDING_DATA.rsvpStorageKey);
      const nameInput = this.mustGet<HTMLInputElement>('input[name="name"]', this.rsvpForm);
      if (!raw) {
        if (this.prefillGuestName && !nameInput.value.trim()) {
          nameInput.value = this.prefillGuestName;
        }
        this.syncGuestVisibility();
        return;
      }
      const saved = JSON.parse(raw) as Partial<SavedRsvp>;
      const messageInput = this.mustGet<HTMLTextAreaElement>('textarea[name="message"]', this.rsvpForm);

      if (saved.name) nameInput.value = saved.name;
      if (saved.attendance === 'yes' || saved.attendance === 'no') {
        this.attendanceSelect.value = saved.attendance;
      }
      if (saved.guests && saved.guests !== '0') {
        this.guestSelect.value = saved.guests;
      }
      if (saved.message) messageInput.value = saved.message;
      this.syncGuestVisibility();
    } catch {
      this.syncGuestVisibility();
    }
  }

  private mustGet<T extends Element>(selector: string, root: ParentNode = document): T {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing required element: ${selector}`);
    return el;
  }
}
