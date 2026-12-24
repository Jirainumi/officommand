import { defineTexts } from '../../i18n';

export const demoTexts = defineTexts({
  en: {
    'title.checkout': 'A calmer checkout page',
    'title.packages': 'Bring the packages up to date',
    'title.darkMode': 'Dark mode for the settings',
    'title.startup': 'Why does the app start slowly?',
    'title.refunds': 'Partial refunds',
    'title.receipts': 'Typo on the receipt',
    'title.links': 'Find broken links',
    'title.guide': 'A first-steps guide',

    'task.prices': 'Find where prices are added up',
    'task.discountTests': 'Write tests for the discounts',
    'task.outline': 'Suggest an outline for the guide',

    'answer.idle':
      'My last task is finished and nothing is waiting. Give me something new whenever you like.',
    'answer.working':
      'I am in the middle of the task you gave me. I change one small thing at a time and check it before I go on. After this step I will run the tests.',
    'answer.waiting':
      'I cannot go on without you. I asked for something I am not allowed to decide alone. As soon as you answer in the conversation, I continue where I stopped.',
    'answer.done': 'I have just finished. The changes are ready for you to look at.',
    'answer.error':
      'I was stopped by an error on the way to the Claude service, not by the work itself. Sending the request again is usually enough.',
    'answer.offline': 'This session has been closed. I am on my way out.',
    'answer.unknown': 'Nothing has been heard from me for a while. I may be inside a very long command.',
    'answer.note': '(This is a prepared demo answer.)',
  },
  tr: {
    'title.checkout': 'Daha sade bir ödeme sayfası',
    'title.packages': 'Paketleri güncelle',
    'title.darkMode': 'Ayarlar için koyu görünüm',
    'title.startup': 'Uygulama neden yavaş açılıyor?',
    'title.refunds': 'Kısmi iade',
    'title.receipts': 'Fişteki yazım hatası',
    'title.links': 'Kırık bağlantıları bul',
    'title.guide': 'İlk adımlar rehberi',

    'task.prices': 'Fiyatların toplandığı yerleri bul',
    'task.discountTests': 'İndirimler için test yaz',
    'task.outline': 'Rehber için bir taslak öner',

    'answer.idle': 'Son işim bitti, sırada bekleyen bir şey yok. İstediğin zaman yeni bir iş verebilirsin.',
    'answer.working':
      'Verdiğin işin ortasındayım. Her seferinde küçük bir değişiklik yapıp kontrol ediyor, sonra devam ediyorum. Bu adımdan sonra testleri çalıştıracağım.',
    'answer.waiting':
      'Sen olmadan devam edemiyorum. Tek başıma karar veremeyeceğim bir şey sordum. Sohbette cevap verdiğin an kaldığım yerden sürdürürüm.',
    'answer.done': 'Az önce bitirdim. Değişiklikler incelemen için hazır.',
    'answer.error':
      'Beni durduran işin kendisi değil, Claude hizmetine giderken çıkan bir hata. İsteği yeniden göndermek çoğu zaman yeterli olur.',
    'answer.offline': 'Bu oturum kapatıldı. Ben de çıkıyorum.',
    'answer.unknown': 'Benden bir süredir haber alınamıyor. Çok uzun süren bir komutun içinde olabilirim.',
    'answer.note': '(Bu, demo için hazırlanmış bir cevaptır.)',
  },
});
