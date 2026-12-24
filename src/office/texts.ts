import { defineTexts } from '../i18n';

export const officeTexts = defineTexts({
  en: {
    'canvas.label':
      'The office. F walks in, arrow keys move, Q and E turn, plus and minus zoom, R shows everything.',
    'canvas.preview': 'The office with its agents at work',
    'noWebGL.title': 'The 3D office cannot be shown here',
    'noWebGL.body':
      'This browser has no WebGL, or it is turned off. Turning on hardware acceleration in the browser settings usually helps.',
    'failed.title': 'The 3D office has stopped',
    'failed.body': 'Something went wrong while drawing it. Reloading the page brings it back.',
    'list.works': 'The list of agents keeps working.',

    'board.title': 'Up next',
    'board.subtitle': 'Road map',

    'walk.move': 'walk',
    'walk.run': 'run',
    'walk.look': 'look around',
    'walk.mouse': 'Mouse',
    'walk.leave': 'leave',
    'walk.back': 'back',
    'walk.eyes': 'Look through {name}’s eyes',
    'walk.talk': 'Talk',
    'walk.forward': 'Walk',
    'eyes.title': 'Through the eyes of {name}',

    'screen.recent': 'Recent moves',
    'screen.nothing': 'Nothing yet',
    'screen.now': 'just now',
    'screen.seconds': '{n} s ago',
    'screen.minutes': '{n} min ago',
    'screen.hours': '{n} h ago',
  },
  tr: {
    'canvas.label':
      'Ofis. F içeri girer, ok tuşları kaydırır, Q ve E döndürür, artı ve eksi yakınlaştırır, R bütün ofisi gösterir.',
    'canvas.preview': 'Ofis ve çalışan ajanlar',
    'noWebGL.title': '3B ofis burada gösterilemiyor',
    'noWebGL.body':
      'Bu tarayıcıda WebGL yok ya da kapalı. Tarayıcı ayarlarından donanım hızlandırmayı açmak çoğu zaman yeterli olur.',
    'failed.title': '3B ofis durdu',
    'failed.body': 'Çizim sırasında bir sorun çıktı. Sayfayı yenilemek ofisi geri getirir.',
    'list.works': 'Ajan listesi çalışmaya devam eder.',

    'board.title': 'Sırada',
    'board.subtitle': 'Yol haritası',

    'walk.move': 'yürü',
    'walk.run': 'koş',
    'walk.look': 'etrafa bak',
    'walk.mouse': 'Fare',
    'walk.leave': 'çık',
    'walk.back': 'geri dön',
    'walk.eyes': 'Gözünden bak: {name}',
    'walk.talk': 'Konuş',
    'walk.forward': 'Yürü',
    'eyes.title': '{name} şu an bunu görüyor',

    'screen.recent': 'Son hareketler',
    'screen.nothing': 'Henüz bir şey yok',
    'screen.now': 'az önce',
    'screen.seconds': '{n} sn önce',
    'screen.minutes': '{n} dk önce',
    'screen.hours': '{n} sa önce',
  },
});
