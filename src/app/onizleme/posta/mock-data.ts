/**
 * Made-up mail for the parts' preview (page.dev.tsx). Every name and
 * address here is invented; nothing is read from skymail-backend.
 */
import type { MailAddress, MailMessage, MessageSummary } from '@/components/mail/types';

/** The preview's clock: dates read the same on every run. */
export const PREVIEW_NOW = new Date('2026-12-03T14:30:00+03:00');

export const ME: MailAddress = { name: 'Ayşe Yılmaz', address: 'ayse.yilmaz@yildizskylab.com' };
export const TEAM: MailAddress = { name: 'SKY LAB', address: 'info@yildizskylab.com' };

const ali: MailAddress = { name: 'Ali Veli', address: 'ali.veli@yildizskylab.com' };
const zeynep: MailAddress = { name: 'Zeynep Arslan', address: 'zeynep.arslan@yildizskylab.com' };
const ece: MailAddress = { name: 'Ece Ak', address: 'ece.ak@ornek-sirket.com' };
const mert: MailAddress = { name: 'Mert Demir', address: 'mert@ornek-universite.edu.tr' };
const burak: MailAddress = { address: 'burak.k@ornek.net' };

export const KNOWN: MailAddress[] = [ali, zeynep, ece, mert, burak, TEAM, { name: 'Deniz Kaya', address: 'deniz.kaya@yildizskylab.com' }];

export const PERSONAL_LIST: MessageSummary[] = [
  {
    id: 'p1',
    from: ece,
    subject: 'Sponsorluk görüşmesi için takvim',
    preview: 'Merhaba Ayşe, gelecek hafta salı ya da çarşamba öğleden sonra uygun musunuz? Sunum dosyasını ekte gönderiyorum.',
    date: '2026-12-03T13:42:00+03:00',
    unread: true,
    starred: false,
    hasAttachments: true,
    threadCount: 3,
  },
  {
    id: 'p2',
    from: mert,
    subject: 'Atölye salonu',
    preview: 'Salon rezervasyonu onaylandı, anahtar teslimi etkinlikten bir saat önce güvenlikten.',
    date: '2026-12-03T10:05:00+03:00',
    unread: true,
    starred: true,
    hasAttachments: false,
  },
  {
    id: 'p3',
    from: zeynep,
    subject: 'Re: Bütçe tablosu',
    preview: 'Son satırdaki toplamı düzelttim, bir bakar mısın?',
    date: '2026-12-02T18:20:00+03:00',
    unread: false,
    starred: false,
    hasAttachments: true,
  },
  {
    id: 'p4',
    from: burak,
    subject: 'Etkinlik kayıt formu çalışmıyor',
    preview: 'Formu gönderince sayfa boş kalıyor. Telefonla denedim.',
    date: '2026-11-28T09:12:00+03:00',
    unread: false,
    starred: false,
    hasAttachments: false,
  },
  {
    id: 'p5',
    from: ali,
    subject: 'Haftalık YK toplantısı notları',
    preview: 'Notları paylaşılan klasöre koydum; kararlar en altta.',
    date: '2025-12-20T21:00:00+03:00',
    unread: false,
    starred: false,
    hasAttachments: false,
  },
];

export const TEAM_LIST: MessageSummary[] = [
  {
    id: 't1',
    from: { name: 'Selin Öz', address: 'selin@ornek-dernek.org' },
    subject: 'Ortak etkinlik önerisi',
    preview: 'Merhabalar, bahar döneminde ortak bir yazılım şenliği düzenlemek istiyoruz.',
    date: '2026-12-03T12:10:00+03:00',
    unread: true,
    starred: false,
    hasAttachments: false,
    hint: 'to-info',
  },
  {
    id: 't2',
    from: { name: 'Kargo Bildirim', address: 'bildirim@ornek-kargo.com' },
    subject: 'Gönderiniz yola çıktı',
    preview: 'Takip numaranız ile gönderinizi izleyebilirsiniz.',
    date: '2026-12-03T08:40:00+03:00',
    unread: false,
    starred: false,
    hasAttachments: false,
    hint: 'released-address',
  },
  {
    id: 't3',
    from: ece,
    subject: 'Fatura bilgileri',
    preview: 'Fatura için vergi numarasını iletebilir misiniz?',
    date: '2026-12-01T16:30:00+03:00',
    unread: false,
    starred: true,
    hasAttachments: true,
    assignedTo: ['Zeynep Arslan'],
    hint: 'bcc',
  },
];

const BODY_HTML = `
<p>Merhaba Ayşe,</p>
<p>Gelecek hafta <b>salı</b> ya da <b>çarşamba</b> öğleden sonra uygun musunuz? Sunum dosyasını ekte gönderiyorum.</p>
<table style="border-collapse:collapse;margin:12px 0">
  <tr><td style="border:1px solid #ddd;padding:6px 10px">Salı</td><td style="border:1px solid #ddd;padding:6px 10px">14:00 – 16:00</td></tr>
  <tr><td style="border:1px solid #ddd;padding:6px 10px">Çarşamba</td><td style="border:1px solid #ddd;padding:6px 10px">15:00 – 17:00</td></tr>
</table>
<p><img data-skymail-remote-src="/api/mail/v1/me/messages/1/remote-images/0" alt="Örnek Şirket" width="120"></p>
<p>Ayrıntılar: <a href="https://ornek-sirket.com/sponsorluk">ornek-sirket.com/sponsorluk</a></p>
<p>Sevgiler,<br>Ece</p>
<blockquote>Önceki iletide: Sunumu bu hafta paylaşabilir misiniz?</blockquote>
`;

export const THREADS: Record<string, MailMessage[]> = {
  p1: [
    {
      id: 'p1-1',
      from: ME,
      to: [ece],
      subject: 'Sponsorluk görüşmesi',
      date: '2026-11-30T11:00:00+03:00',
      preview: 'Merhaba Ece Hanım, kulübümüzün bahar etkinlikleri için sponsorluk görüşmesi yapmak isteriz.',
      text: 'Merhaba Ece Hanım,\n\nKulübümüzün bahar etkinlikleri için sponsorluk görüşmesi yapmak isteriz.\n\nAyşe',
    },
    {
      id: 'p1-2',
      from: ece,
      to: [ME],
      subject: 'Re: Sponsorluk görüşmesi',
      date: '2026-12-01T09:30:00+03:00',
      preview: 'Memnuniyetle. Sunumu bu hafta paylaşabilir misiniz?',
      text: 'Memnuniyetle. Sunumu bu hafta paylaşabilir misiniz?',
    },
    {
      id: 'p1-3',
      from: ece,
      to: [ME],
      cc: [ali, TEAM],
      subject: 'Sponsorluk görüşmesi için takvim',
      date: '2026-12-03T13:42:00+03:00',
      unread: true,
      preview: 'Merhaba Ayşe, gelecek hafta salı ya da çarşamba öğleden sonra uygun musunuz?',
      html: BODY_HTML,
      attachments: [
        { id: 'a1', name: 'sponsorluk-sunumu.pdf', size: 2_480_000, contentType: 'application/pdf', href: '#' },
        { id: 'a2', name: 'etkinlik-afisi.png', size: 412_000, contentType: 'image/png', href: '#' },
      ],
    },
  ],
  t1: [
    {
      id: 't1-1',
      from: { name: 'Selin Öz', address: 'selin@ornek-dernek.org' },
      to: [TEAM],
      subject: 'Ortak etkinlik önerisi',
      date: '2026-12-03T12:10:00+03:00',
      unread: true,
      preview: 'Merhabalar, bahar döneminde ortak bir yazılım şenliği düzenlemek istiyoruz.',
      text: 'Merhabalar,\n\nBahar döneminde ortak bir yazılım şenliği düzenlemek istiyoruz. Uygun olduğunuzda görüşelim.\n\nhttps://ornek-dernek.org/senlik\n\nSelin',
    },
  ],
};

/** A message without a thread of its own in the preview: its row as one message. */
export function threadFor(summary: MessageSummary): MailMessage[] {
  return (
    THREADS[summary.id] ?? [
      {
        id: `${summary.id}-1`,
        from: summary.from,
        to: [ME],
        subject: summary.subject,
        date: summary.date,
        preview: summary.preview,
        text: summary.preview,
      },
    ]
  );
}

export const SIGNATURES: Record<string, string> = {
  [ME.address]: '<b>Ayşe Yılmaz</b><br>SKY LAB Yönetim Kurulu<br><a href="https://yildizskylab.com">yildizskylab.com</a>',
  [TEAM.address]: '<b>SKY LAB</b><br>Yıldız Teknik Üniversitesi<br><a href="https://yildizskylab.com">yildizskylab.com</a>',
};
