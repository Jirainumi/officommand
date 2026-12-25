import { defineTexts } from '../i18n';

export const landingTexts = defineTexts({
  en: {
    'page.title': 'Officommand: agents in the office, you in command',
    'nav.label': 'On this page',
    'nav.data': 'Privacy',
    'nav.install': 'Setup',
    'nav.questions': 'Questions',
    'nav.roadmap': 'Roadmap',
    skip: 'Skip to the content',

    'hero.title': 'Agents in the office.',
    'hero.command': 'You in command.',
    'hero.text':
      'Officommand brings your Claude Code sessions and their subagents together in a 3D office on your own computer. You see at a glance who is working, who has finished and who is waiting for your decision.',
    'hero.open': 'Open your office',
    'hero.demo': 'Try the demo first',
    'hero.scope': 'Works with Claude Code only.\nNo account, no cloud.',
    'hero.onward': 'Look around the office',

    'office.missing': 'The live office could not be loaded. Reloading the page usually helps.',

    'live.working': '{n} working',
    'live.waiting': '{n} waiting for you',
    'live.demo': 'A demo. The agents are not real.',
    'themes.label': 'Pick an office, and the page takes on its colors.',

    'waiting.title': 'You have the final say',
    'waiting.text':
      'When an agent needs your permission, an answer or a decision, it gets up from its desk and a yellow question mark lights up above its head. The link next to every main agent opens its conversation in the Claude desktop app. You go straight to the right one and decide.',
    'waiting.nobody':
      'Nobody is waiting for your decision right now. As soon as an agent asks for something, you see it here.',

    'team.title': 'The whole team in plain view',
    'team.text':
      'When an agent delegates work, its subagents come into the office and sit down nearby. You can read in plain words what everyone is doing.',

    'free.title': 'Free hands are easy to spot',
    'free.text':
      'An agent with nothing to do settles in the lounge or heads for the kitchen. If two are free, they may play table tennis. When work comes in, they go back to their desks.',
    'free.now': 'Free right now: {names}',

    'screen.title': 'Walk your office, see the work up close',
    'screen.text':
      'Step in at eye level and walk between the desks with keyboard and mouse. Next to an agent, you can look through their eyes and read on their monitor what they are doing right now.',

    'ask.title': 'Ask for a report',
    'ask.text':
      'Ask an agent what it is doing and why. A read-only copy of the session answers, so the work itself is not interrupted. It uses tokens, so this stays off until you turn it on.',
    'ask.button': 'Ask {name}: “What are you doing?”',
    'ask.question': 'What are you doing?',

    'states.title': 'Seven states at a glance',
    'states.text':
      'Everything you see comes from events that Claude Code itself reports. An error appears only when Claude Code has reported one. When there is no news, the office says so instead of guessing.',
    'states.now': 'In the demo right now',
    'states.nobody': 'nobody',
    'states.waiting':
      'Needs your permission, an answer or a decision. This includes work that ends with a question to you',
    'states.working': 'Busy with your request. You can read what it is doing: writing code, running tests',
    'states.done': 'Has just finished and will be available again shortly',
    'states.idle': 'The session is open and there is nothing to do',
    'states.error': 'Claude Code reported an error. You also see which kind',
    'states.unknown': 'Was working, but has not been heard from for {minutes} minutes',
    'states.offline': 'The session has ended, and the agent is walking out',

    'restart.title': 'Everyone is still there after a restart',
    'restart.text':
      'Your agents come back with the same names, looks and conversations, even if the computer was switched off. The office cannot know what happened while it was closed. After a longer break, an agent that was working or waiting for you shows “Unknown” until its next step.',
    'restart.expiry':
      'After a {hours}-hour silence an agent does not come back, unless it is waiting for you. Then it stays for {waitingHours} hours.',

    'how.title': 'How it works',
    'how.computer': 'Your computer',
    'how.claude.title': 'Claude Code',
    'how.claude.text': 'Works as it always does and reports what happens through its official hooks.',
    'how.hook.title': 'Hook',
    'how.hook.text':
      'A small program that Claude Code runs on every event. It passes on a short list of details and drops the rest.',
    'how.service.title': 'Local service',
    'how.service.text': 'Works out what each agent is doing and remembers the latest state for the next start.',
    'how.browser.title': 'Your browser',
    'how.browser.text': 'Draws the office. Even the fonts come from your own computer.',

    'data.title': 'You also control what leaves',
    'data.text':
      'The office sends nothing over the internet unless you allow it. The hook sees a lot, but it passes on only what is listed under “Passed on to the local service”, and only to that service on your own computer.',
    'data.sent': 'Passed on to the local service',
    'data.sent.event': 'Name and time of the event',
    'data.sent.ids': 'IDs of the session and the subagent',
    'data.sent.project': 'Folder name of the project, not its path',
    'data.sent.title': 'Name of the conversation, if it has one',
    'data.sent.tool': 'Name of the tool, such as Read or Edit',
    'data.sent.command': 'Kind of command or background work as one word, such as test or build',
    'data.sent.subagent': 'Type of subagent, the short description of its task and whether it has delivered its result',
    'data.sent.error': 'Kind of error, such as a usage limit',
    'data.sent.asks': 'Whether the agent is asking you something, only as yes or no',
    'data.sent.file': 'File name without its path, only if you turn this on',
    'data.kept': 'Never leaves the hook',
    'data.kept.prompts': 'Your prompts and all messages',
    'data.kept.commands': 'The commands themselves',
    'data.kept.files': 'The contents of your files',
    'data.kept.tools': 'Everything else that goes into tools or comes out of them',
    'data.kept.paths': 'Folder paths',
    'data.kept.errors': 'The wording of errors',
    'data.service':
      'The service listens on an address that only this computer can reach ({address}). It shows your office only to browsers you have let in. There is no telemetry.',
    'data.saved':
      'So that your agents survive a restart, the service keeps one small file in its data folder on this computer. It holds only what the office can show anyway, such as names, states, projects, conversation names and the latest activity. Nothing listed under “Never leaves the hook” is in it.',
    'data.talk':
      'Two things use the internet, each only if you turn it on. When you ask an agent something, your question and the conversation so far go to Anthropic through Claude Code. When you let the office look for new versions, it asks GitHub once a day. GitHub sees your IP address, but nothing about your agents.',

    'install.title': 'Setup',
    'install.text':
      'You need Claude Code and Node.js 20.19 or newer. Open a terminal in the project folder and run these commands in order.',
    'install.packages': 'Downloads the packages the program uses.',
    'install.setup':
      'Builds the program and asks where to add the hooks: to all projects, to one project or nowhere for now. Your Claude Code settings are backed up first.',
    'install.start': 'Starts the service, lets your browser in and opens the office.',
    'install.address':
      'From then on this browser finds it at {address}. To let another one in, run npm start -- --no-open and open the printed address there.',
    'install.autostart':
      'Optional. From then on the office starts in the background when you sign in, without opening a window or a browser tab. Windows only for now.',
    'install.systems':
      'Developed and tested on Windows. It is written for macOS and Linux too, but has not been tried there yet.',

    'questions.title': 'Questions',
    'questions.tools.q': 'Does it work with other coding agents?',
    'questions.tools.a': 'No. It supports Claude Code only, and nothing else is planned.',
    'questions.slow.q': 'Does it slow Claude Code down?',
    'questions.slow.a':
      'You should not notice it. The hooks run in the background and never change what Claude Code does. If the service is not running, Claude Code simply carries on.',
    'questions.tokens.q': 'Does it use tokens?',
    'questions.tokens.a':
      'Watching uses none. Only talking to an agent does, and that is off until you turn it on.',
    'questions.allowed.q': 'I gave permission. Why is the agent still waiting?',
    'questions.allowed.a':
      'The office usually notices your answer within seconds, or within a quarter of a minute if you were away for long. Claude Code does not report it by itself, so the office asks its command line, claude. If that is not installed, or if you answered within the first three seconds, the agent stops waiting when the step you allowed has finished.',
    'questions.name.q': 'Why do some conversations have no name?',
    'questions.name.a':
      'The name arrives with your next message in that conversation. Names from the Claude desktop app reach the office. In a terminal, only names you set yourself do, for example with /rename.',
    'questions.talk.q': 'How do I turn on talking to agents?',
    'questions.talk.a':
      'Set chat to true in the file ~/.officommand/config.json. Then run npm run stop and npm start in the project folder.',
    'questions.stop.q': 'How do I stop the office?',
    'questions.stop.a':
      'Closing the browser tab does not stop it. Press Ctrl+C in its terminal or run npm run stop in the project folder, which also stops an office running in the background. If you no longer want it to start with the computer, run npm run autostart -- off.',
    'questions.remove.q': 'How do I uninstall it?',
    'questions.remove.a':
      'Run npm run remove in the project folder. It removes only its own hooks, turns off starting with the computer and asks before it deletes its data. After that you can delete the folder.',
    'questions.anthropic.q': 'Is this made by Anthropic?',
    'questions.anthropic.a':
      'No. Officommand is an independent program by Jirainumi and has no connection to Anthropic.',

    'roadmap.title': 'Roadmap',
    'roadmap.text': 'None of this exists yet, and there are no dates.',
    'roadmap.next': 'Next',
    'roadmap.later': 'Later',

    'footer.motto': 'Your office. Your command.',
    'footer.by': 'Made by Jirainumi',
    'footer.license': 'Version {version}, MIT License',
    'footer.independent':
      'Not affiliated with Anthropic. Claude and Claude Code are products of Anthropic.',
  },
  tr: {
    'page.title': 'Officommand: ajanların ofiste, komuta sende',
    'nav.label': 'Bu sayfada',
    'nav.data': 'Gizlilik',
    'nav.install': 'Kurulum',
    'nav.questions': 'Sorular',
    'nav.roadmap': 'Yol haritası',
    skip: 'İçeriğe geç',

    'hero.title': 'Ajanların ofiste.',
    'hero.command': 'Komuta sende.',
    'hero.text':
      'Officommand, Claude Code oturumlarını ve alt ajanlarını kendi bilgisayarındaki üç boyutlu bir ofiste toplar. Kim çalışıyor, kim bitirdi, kim senin kararını bekliyor, bir bakışta görürsün.',
    'hero.open': 'Ofisini aç',
    'hero.demo': 'Önce demoyu dene',
    'hero.scope': 'Yalnız Claude Code ile çalışır.\nHesap yok, bulut yok.',
    'hero.onward': 'Ofisi gez',

    'office.missing': 'Canlı ofis yüklenemedi. Sayfayı yenilemek çoğu zaman yeterli olur.',

    'live.working': '{n} ajan çalışıyor',
    'live.waiting': '{n} ajan seni bekliyor',
    'live.demo': 'Bu bir demo, ajanlar gerçek değil.',
    'themes.label': 'Bir ofis seç, sayfa da onun renklerine boyansın.',

    'waiting.title': 'Son söz sende',
    'waiting.text':
      'Bir ajan izin, cevap ya da karar istediğinde masasından kalkar, başında sarı bir soru işareti yanar. Her ana ajanın yanındaki bağlantı, sohbetini Claude masaüstü uygulamasında açar. Doğru sohbete gider, kararını verirsin.',
    'waiting.nobody': 'Şu an kararını bekleyen yok. Biri soru sorduğu an burada görürsün.',

    'team.title': 'Bütün ekip gözünün önünde',
    'team.text':
      'Bir ajan iş dağıtınca alt ajanları ofise gelir, onun yakınına oturur. Herkesin o an ne yaptığı açıkça yazar.',

    'free.title': 'Kimin eli boş, hemen görürsün',
    'free.text':
      'İşi olmayan ajan dinlenme köşesine oturur ya da mutfağa gider. İki ajan boşsa masa tenisi oynayabilirler. İş gelince masalarına dönerler.',
    'free.now': 'Şu an boşta: {names}',

    'screen.title': 'Ofisini dolaş, işi yerinde gör',
    'screen.text':
      'Ofise göz hizasından gir, klavye ve fareyle masaların arasında dolaş. Bir ajanın yanına gelince onun gözünden bakabilir, o an ne yaptığını monitöründen okuyabilirsin.',

    'ask.title': 'Rapor iste',
    'ask.text':
      'Bir ajana ne yaptığını ve nedenini sor. Cevabı oturumun salt okunur bir kopyası verir, asıl iş bölünmez. Token harcadığı için bu özellik sen açana kadar kapalıdır.',
    'ask.button': '{name} adlı ajana sor: “Ne yapıyorsun?”',
    'ask.question': 'Ne yapıyorsun?',

    'states.title': 'Yedi durum, tek bakış',
    'states.text':
      'Gördüğün her şey Claude Code’un kendi bildirdiği olaylardan gelir. Hata, yalnız Claude Code hata bildirdiyse görünür. Haber gelmiyorsa ofis tahmin yürütmez, bilmediğini söyler.',
    'states.now': 'Şu an demoda',
    'states.nobody': 'kimse yok',
    'states.waiting': 'Senden izin, cevap ya da karar bekliyor. İşini sana bir soruyla bitirdiğinde de böyle görünür',
    'states.working': 'İsteğinle uğraşıyor. Ne yaptığı açıkça yazar: kod yazıyor, test yapıyor',
    'states.done': 'İşini az önce bitirdi, birazdan müsait olur',
    'states.idle': 'Oturum açık, yapacak iş yok',
    'states.error': 'Claude Code hata bildirdi. Türü de yazar',
    'states.unknown': 'Çalışıyordu ama {minutes} dakikadır haber yok',
    'states.offline': 'Oturum kapandı, ajan kapıya yürüyor',

    'restart.title': 'Yeniden başlatınca herkes yerinde',
    'restart.text':
      'Bilgisayar kapanmış olsa bile ajanların aynı ad, aynı görünüm ve aynı sohbetle geri gelir. Ofis kapalıyken neler olduğu bilinmez: ara uzun sürdüyse, çalışan ya da seni bekleyen ajan bir sonraki adımına kadar “Bilinmiyor” görünür.',
    'restart.expiry':
      '{hours} saattir ses çıkmayan ajan geri gelmez; seni bekliyorsa {waitingHours} saat kalır.',

    'how.title': 'Nasıl çalışıyor',
    'how.computer': 'Senin bilgisayarın',
    'how.claude.title': 'Claude Code',
    'how.claude.text': 'Her zamanki gibi çalışır, olanları resmî hook’larıyla bildirir.',
    'how.hook.title': 'Hook',
    'how.hook.text':
      'Claude Code’un her olayda çalıştırdığı küçük bir program. Kısa bir listedekileri iletir, gerisini atar.',
    'how.service.title': 'Yerel servis',
    'how.service.text': 'Hangi ajanın ne yaptığını çıkarır, son durumu bir sonraki açılış için saklar.',
    'how.browser.title': 'Tarayıcın',
    'how.browser.text': 'Ofisi çizer. Yazı tipleri bile kendi bilgisayarından gelir.',

    'data.title': 'Neyin çıkacağı da senin kontrolünde',
    'data.text':
      'Sen izin vermedikçe ofis internete hiçbir şey göndermez. Hook çok şey görür ama yalnız “Yerel servise iletilenler” altında yazanları iletir, onu da yalnız kendi bilgisayarındaki servise.',
    'data.sent': 'Yerel servise iletilenler',
    'data.sent.event': 'Olayın adı ve zamanı',
    'data.sent.ids': 'Oturumun ve alt ajanın kimliği',
    'data.sent.project': 'Projenin klasör adı, yolu değil',
    'data.sent.title': 'Sohbetin adı, eğer varsa',
    'data.sent.tool': 'Aracın adı, örneğin Read ya da Edit',
    'data.sent.command': 'Komutun ya da arka planda süren işin türü, tek kelimeyle: test, derleme gibi',
    'data.sent.subagent': 'Alt ajanın türü, görevinin kısa açıklaması ve sonucunu verip vermediği',
    'data.sent.error': 'Hatanın türü, örneğin kullanım sınırı',
    'data.sent.asks': 'Ajanın sana bir şey sorup sormadığı, yalnız evet ya da hayır',
    'data.sent.file': 'Yalnız sen açarsan dosyanın adı, yolu değil',
    'data.kept': 'Hook’tan hiç çıkmayanlar',
    'data.kept.prompts': 'İsteklerin ve bütün mesajlar',
    'data.kept.commands': 'Komutların kendisi',
    'data.kept.files': 'Dosyalarının içeriği',
    'data.kept.tools': 'Araçlara giren ve çıkan diğer her şey',
    'data.kept.paths': 'Klasör yolları',
    'data.kept.errors': 'Hataların metni',
    'data.service':
      'Servis yalnız bu bilgisayardan ulaşılan bir adresi dinler ({address}). Ofisini yalnız izin verdiğin tarayıcılara gösterir. Kullanım verisi toplanmaz.',
    'data.saved':
      'Servis, yeniden başlayınca ajanların kaybolmasın diye bu bilgisayardaki veri klasöründe küçük bir dosya tutar. İçinde yalnız ofisin zaten gösterebildikleri var: ad, durum, proje, sohbet adı ve son hareketler gibi. Hook’tan hiç çıkmayanlar orada da yoktur.',
    'data.talk':
      'İnternet yalnız iki şey için kullanılır, ikisi de sen açarsan. Bir ajana soru sorduğunda sorun ve o ana kadarki sohbet, Claude Code üzerinden Anthropic’e gider. Yeni sürümlere bakmasına izin verirsen ofis günde bir kez GitHub’a sorar. GitHub IP adresini görür, ajanların hakkında hiçbir şey görmez.',

    'install.title': 'Kurulum',
    'install.text':
      'Claude Code ve Node.js 20.19 ya da daha yenisi gerekir. Proje klasöründe bir terminal aç, bunları sırayla çalıştır.',
    'install.packages': 'Programın kullandığı paketleri indirir.',
    'install.setup':
      'Programı derler ve hook’ların nereye kurulacağını sorar: bütün projeler, tek proje ya da şimdilik hiçbiri. Claude Code ayarlarını önce yedekler.',
    'install.start': 'Servisi başlatır, tarayıcına izin verir ve ofisi açar.',
    'install.address':
      'Bu tarayıcı ofisi bundan sonra {address} adresinde bulur. Başka bir tarayıcıya izin vermek için npm start -- --no-open çalıştır, yazdığı adresi orada aç.',
    'install.autostart':
      'Yalnız istersen: ofis bundan sonra oturum açtığında arka planda başlar, pencere ya da tarayıcı sekmesi açmaz. Şimdilik yalnız Windows’ta çalışır.',
    'install.systems':
      'Windows’ta geliştirildi ve denendi. macOS ve Linux için de yazıldı ama orada henüz denenmedi.',

    'questions.title': 'Sorular',
    'questions.tools.q': 'Başka kodlama ajanlarıyla çalışır mı?',
    'questions.tools.a': 'Hayır. Yalnız Claude Code desteklenir, başkası planda da yok.',
    'questions.slow.q': 'Claude Code’u yavaşlatır mı?',
    'questions.slow.a':
      'Fark etmemen gerekir. Hook’lar arka planda çalışır ve Claude Code’un yaptığı işi hiç değiştirmez. Servis kapalıysa Claude Code yoluna devam eder.',
    'questions.tokens.q': 'Token harcar mı?',
    'questions.tokens.a':
      'İzlemek harcamaz. Yalnız ajanla konuşmak harcar, o da sen açana kadar kapalıdır.',
    'questions.allowed.q': 'İzin verdim, ajan neden hâlâ bekliyor görünüyor?',
    'questions.allowed.a':
      'Ofis cevabını genelde birkaç saniyede görür, uzun süre beklettiysen çeyrek dakikayı bulabilir. Claude Code bunu kendiliğinden bildirmez, ofis onun komut satırı aracına (claude) sorar. O kurulu değilse ya da ilk üç saniyede cevap verdiysen ajan, izin verdiğin adım bitince beklemekten çıkar.',
    'questions.name.q': 'Bazı sohbetlerin adı neden yok?',
    'questions.name.a':
      'Ad, o sohbete yazdığın bir sonraki mesajla gelir. Claude masaüstü uygulamasındaki adlar ofise ulaşır. Terminalde ise yalnız senin verdiğin adlar ulaşır, örneğin /rename ile verdiklerin.',
    'questions.talk.q': 'Ajanlarla konuşmayı nasıl açarım?',
    'questions.talk.a':
      '~/.officommand/config.json dosyasında chat değerini true yap. Sonra proje klasöründe önce npm run stop, ardından npm start çalıştır.',
    'questions.stop.q': 'Ofisi nasıl durdururum?',
    'questions.stop.a':
      'Tarayıcı sekmesini kapatmak ofisi durdurmaz. Çalıştığı terminalde Ctrl+C’ye bas ya da proje klasöründe npm run stop çalıştır. Bu komut arka plandaki ofisi de durdurur. Artık bilgisayarla birlikte başlamasın istersen npm run autostart -- off çalıştır.',
    'questions.remove.q': 'Nasıl kaldırırım?',
    'questions.remove.a':
      'Proje klasöründe npm run remove çalıştır. Yalnız kendi hook’larını çıkarır, bilgisayarla birlikte başlamayı kapatır, verilerini silmeden önce sorar. Sonra klasörü silebilirsin.',
    'questions.anthropic.q': 'Bu, Anthropic’in bir ürünü mü?',
    'questions.anthropic.a':
      'Hayır. Officommand, Jirainumi’nin geliştirdiği bağımsız bir programdır. Anthropic ile bağlantısı yoktur.',

    'roadmap.title': 'Yol haritası',
    'roadmap.text': 'Bunların hiçbiri henüz yok, tarih de verilmiyor.',
    'roadmap.next': 'Sırada',
    'roadmap.later': 'Sonra',

    'footer.motto': 'Ofis senin, komuta sende.',
    'footer.by': 'Geliştiren: Jirainumi',
    'footer.license': 'Sürüm {version}, MIT lisansı',
    'footer.independent':
      'Anthropic ile bağlantısı yoktur. Claude ve Claude Code, Anthropic’in ürünleridir.',
  },
});
