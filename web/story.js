(function (root) {
  "use strict";

  // ============================================================
  // ISSG Story Engine - "response rules" (paling spesifik menang)
  // Semua teks di bawah ini adalah data, bukan logika berlapis.
  // ============================================================

  const CARD_RULES = [
    // PERUBAHAN & LAJU
    {card:"momentum",if:{mom:"up",share:"lose"},t:["Pemain +{d}, tapi market share {share0}% jadi {share}%. Server lain tumbuh lebih kencang.","Naik {d} pemain, kalah cepat dari pasar: porsinya kini {share}%.","+{d} di angka, minus di porsi. Share turun ke {share}%."]},
    {card:"momentum",if:{mom:"up",share:"gain"},t:["+{d} pemain dan share naik ke {share}%. Tumbuhnya di atas rata-rata pasar.","Gas terus: {d} pemain tambahan, porsi {share0}% jadi {share}%.","Bukan cuma ikut ramai. Share naik ke {share}% lewat +{d} pemain."]},
    {card:"momentum",if:{mom:"up",share:"gain",market:"down"},t:["Lawan arus: pasar turun, server ini malah +{d} pemain.","Saat server lain menyusut, yang ini naik {d}. Share kini {share}%.","Momentum langka: +{d} di tengah pasar yang melemah."]},
    {card:"momentum",if:{mom:"up",streak:{min:4}},t:["Naik {streak} update berturut-turut, total +{d}. Momentumnya nyata.","Streak hijau {streak}x. Belum ada tanda berhenti di {p} pemain.","{streak} kenaikan beruntun membawa angka ke {p}."]},
    {card:"momentum",if:{mom:"up",rec:"dekat"},t:["+{d} dan tinggal selangkah dari record bulan ini ({rec}).","Kini {p}, record {rec}. Kalau laju bertahan, record bisa disentuh.","Mendekati batas tertinggi: {p} dari {rec}."]},
    {card:"momentum",if:{mom:"down",market:"down"},t:["Turun {d} pemain, tapi pasar juga turun. Bisa jadi efek jam sepi.","{d} pemain keluar, searah dengan ISSG. Belum tentu masalah server.","Melemah bareng pasar: kini {p} pemain."]},
    {card:"momentum",if:{mom:"down",market:"up"},t:["Pasar naik, server ini turun {d}. Penyebabnya layak dicek di server sendiri.","Melawan arus ke bawah: -{d} saat server lain bertambah.","{p} pemain, turun {d} di saat ISSG justru menguat."]},
    {card:"momentum",if:{mom:"down",streak:{max:-4}},t:["Turun {absStreak} update beruntun, total -{d}.","Streak merah {absStreak}x. Angka terus terkikis ke {p}.","{absStreak} penurunan berturut-turut, belum ada pantulan."]},
    {card:"momentum",if:{mom:"down",daypart:"subuh"},t:["-{d} di jam subuh itu lazim. Nilai lagi setelah pagi. Kini {p}.","Jam tidur: {p} pemain tersisa, turun {d}.","Penurunan {d} jatuh di dini hari, waktu paling sepi."]},
    {card:"momentum",if:{mom:"flat",size:"besar"},t:["Bertahan di {p} pemain. Untuk server sebesar ini, stabil itu modal.","Datar di {p}: basis pemainnya tidak goyah.","{p} pemain dan nyaris tidak bergerak."]},
    {card:"momentum",if:{mom:"flat",size:"kecil"},t:["Masih di kisaran {p} pemain. Butuh pemicu untuk naik kelas.","{p} pemain, belum ada gerak berarti.","Jalan di tempat di angka {p}."]},
    // POSISI SEKARANG
    {card:"position",if:{pos:"puncak",daypart:"prime"},t:["{p} pemain, peak rentang, pas di prime time.","Jam emas: {p} online, level tertinggi periode ini.","Prime time lagi penuh-penuhnya: {p} pemain."]},
    {card:"position",if:{pos:"puncak",daypart:["subuh","pagi"]},t:["{p} pemain di jam yang biasanya sepi. Tidak biasa.","Peak rentang justru di pagi hari: {p}.","Ramai lebih awal: {p} online."]},
    {card:"position",if:{pos:"lantai",daypart:["siang","sore","prime"]},t:["{p} pemain, titik terendah, padahal ini jam aktif. Perlu dipantau.","Sepi di jam ramai: tinggal {p}.","Lantai rentang ({p}) terjadi di waktu yang harusnya hidup."]},
    {card:"position",if:{pos:["atas","puncak"],chase:"ketat"},t:["{p} pemain, cuma {gapUp} di belakang {above}. Rank bisa berubah kapan saja.","Selisih {gapUp} dari {above}. Balapan rank #{rankUp} terbuka.","{gapUp} pemain lagi untuk menyalip {above}."]},
    {card:"position",if:{size:"besar",rank:1},t:["Rank #1 dengan {p} pemain, unggul {gapDown} dari {below}.","Masih raja ISSG: {p} online, jarak {gapDown} ke nomor dua.","{p} pemain menjaga posisi puncak leaderboard."]},
    // TERTINGGI
    {card:"high",if:{rec:"dekat"},t:["Peak rentang {peak} pukul {peakTime}. Record bulan ini {rec}, sudah sangat dekat.","{peak} pemain di {peakTime}; tinggal tipis dari record {rec}.","Level record: peak {peak} vs tertinggi bulan {rec}."]},
    {card:"high",if:{rec:"jauh"},t:["Peak rentang {peak}, masih jauh dari record bulan ini {rec}.","Tertinggi {peak} ({peakTime}). Server ini pernah sampai {rec}.","Dari record {rec}, rentang ini baru menyentuh {peak}."]},
    {card:"high",if:{},t:["Peak {peak} pemain pukul {peakTime}. Record bulan ini {rec}.","Titik tertinggi {peak} tercatat {peakTime}.","{peak} online di {peakTime}, itu puncak rentang ini."]},
    // TERENDAH
    {card:"low",if:{size:"besar"},t:["Paling sepi pun masih {min} pemain ({minTime}). Basisnya tebal.","Lantai {min} di {minTime}, angka yang buat banyak server itu peak.","Titik terendah {min}, tetap ramai."]},
    {card:"low",if:{size:"kecil"},t:["Terendah {min} pemain di {minTime}. Jam rawan bikin player pergi karena sepi.","Sempat tinggal {min} ({minTime}).","Lantai {min}: isi jam ini kalau mau naik kelas."]},
    {card:"low",if:{},t:["Terendah {min} pemain pukul {minTime}; peak-nya {peak}.","Jam tersepi {minTime}: {min} pemain.","Rentang geraknya {min} sampai {peak}."]},
    // KAPASITAS
    {card:"capacity",if:{occ:"penuh"},t:["{p}/{cap} slot, sisa {free}. Player baru bisa mentok.","Full house: {occ_pct}% terisi.","Tinggal {free} slot dari {cap}."]},
    {card:"capacity",if:{occ:"padat",daypart:"prime"},t:["Prime time, {occ_pct}% slot terisi. Sisa {free}.","Malam padat: {p} dari {cap}.","{free} slot tersisa di jam puncak."]},
    {card:"capacity",if:{occ:"lega",size:"besar"},t:["{p} pemain di {cap} slot. Ramai dan masih sangat lega.","Ruang {free} slot; kapasitas bukan batasan.","Terisi {occ_pct}% saja meski pemainnya banyak."]},
    {card:"capacity",if:{},t:["{p} dari {cap} slot ({occ_pct}%), sisa {free}.","Terisi {occ_pct}%: {free} kursi kosong.","Kapasitas {cap}, dipakai {p}."]},
    // PANGSA PASAR
    {card:"share",if:{share:"gain",rankMove:"up"},t:["Share {share}% dan naik ke rank #{rank}.","Naik kelas: kini #{rank} dengan porsi {share}%.","{share}% pasar, peringkat ikut terangkat ke #{rank}."]},
    {card:"share",if:{share:"lose",rank:1},t:["Masih #1, tapi porsinya menipis: {share0}% jadi {share}%.","Takhta aman untuk sekarang, share turun ke {share}%.","Nomor satu dengan porsi mengecil ({share}%)."]},
    {card:"share",if:{size:"kecil"},t:["Porsi {share}% di rank #{rank}. Selisih ke atasnya {gapUp} pemain.","#{rank}, butuh {gapUp} pemain lagi untuk naik satu anak tangga.","{share}% dari ISSG."]},
    {card:"share",if:{},t:["{share}% dari seluruh pemain ISSG, rank #{rank}.","Dari tiap 100 pemain ISSG, sekitar {sharePer100} ada di sini.","Rank #{rank} dengan market share {share}%."]},
    // HEALTH
    {card:"health",if:{cov:"tipis"},t:["Skor {score}/100, masih sementara: data baru {hours} jam.","{score}/100 dari rekaman {hours} jam. Bisa berubah.","Nilai awal {score}, tunggu data lebih panjang."]},
    {card:"health",if:{},t:["Skor {score}/100. Paling lemah: {weak} ({weakScore}).","{score}/100; yang perlu dibenahi {weak}, nilainya {weakScore}.","Komponen {weak} ({weakScore}) menahan skor di {score}."]}
  ];

  const TWISTS = [
    {id:"yday_up",if:{yday:"up"},t:["Dibanding jam yang sama kemarin: +{yPct}%.","Kemarin jam segini lebih sepi {yPct}%."]},
    {id:"yday_down",if:{yday:"down"},t:["Dibanding jam yang sama kemarin: -{yPct}%.","Kemarin jam segini lebih ramai {yPct}%."]},
    {id:"wk_prime",if:{weekend:true,daypart:"prime"},t:["Ini malam akhir pekan, momen paling layak diadu.","Weekend prime time: angka sekarang jadi tolok ukur."]},
    {id:"wk_day",if:{weekend:true,daypart:["siang","sore"]},t:["Akhir pekan siang, biasanya waktu pemain santai masuk.","Weekend: perhatikan lanjutannya nanti malam."]},
    {id:"prime_up",if:{daypart:"prime",mom:"up"},t:["Prime time masih berjalan.","Malam belum selesai."]},
    {id:"chase",if:{chase:"ketat"},t:["Jarak ke {above} cuma {gapUp}.","{above} hanya {gapUp} di depan."]},
    {id:"record",if:{rec:"dekat"},t:["Record bulan ini {rec} ada di depan mata.","Tinggal tipis dari record {rec}."]},
    {id:"wild",if:{vol:"liar"},t:["Geraknya lagi liar, cek lagi sebentar lagi.","Ayunannya besar, jangan menilai dari satu angka."]},
    {id:"calm_big",if:{vol:"tenang",size:"besar"},t:["Stabil di skala besar, itu jarang.","Gerakannya halus."]},
    {id:"recov",if:{event:"recovery"},t:["Sudah pulih dari penurunan sebelumnya.","Guncangan tadi sudah lewat."]},
    {id:"drop",if:{event:"drop"},t:["Ada penurunan tajam yang belum pulih.","Jatuh tajamnya belum terbayar."]},
    {id:"thin",if:{cov:"tipis"},t:["Data baru {hours} jam, baca sebagai sementara.","Rekaman masih pendek ({hours} jam)."]}
  ];

  // Headline utama server & ISSG. Paling spesifik menang.
  const HEADLINE_RULES = [
    {if:{scope:"server",mom:"up",share:"lose"},t:["{s} naik {d}, tapi porsinya menyusut","{s}: +{d} pemain, kalah cepat dari pasar"]},
    {if:{scope:"server",mom:"up",share:"gain"},t:["{s} ngebut: +{d}, share {share}%","{s} rebut porsi pasar, +{d} pemain"]},
    {if:{scope:"server",mom:"up",market:"down"},t:["{s} lawan arus: +{d} saat pasar turun"]},
    {if:{scope:"server",mom:"down",market:"up"},t:["{s} tertinggal: -{d} saat pasar naik","{s} melemah {d} di pasar yang menguat"]},
    {if:{scope:"server",mom:"down",market:"down"},t:["{s} ikut turun {d} bersama pasar"]},
    {if:{scope:"server",rec:"dekat"},t:["{s} mendekati record: {p} dari {rec}"]},
    {if:{scope:"server",chase:"ketat"},t:["{s} cuma {gapUp} di belakang {above}"]},
    {if:{scope:"server",rank:1,mom:"flat"},t:["{s} kokoh di puncak dengan {p}"]},
    {if:{scope:"server",event:"drop"},t:["{s} jatuh tajam, kini {p} pemain"]},
    {if:{scope:"server"},t:["{s}: {p} pemain, rank #{rank}"]},
    {if:{scope:"issg",mom:"up",daypart:"prime"},t:["Prime time: ISSG tembus {p} pemain"]},
    {if:{scope:"issg",mom:"up"},t:["ISSG menguat ke {p}, {up} server naik","Traffic SA-MP Indonesia naik: {p} online"]},
    {if:{scope:"issg",mom:"down",daypart:"subuh"},t:["ISSG masuk jam tidur: {p} pemain"]},
    {if:{scope:"issg",mom:"down"},t:["ISSG melemah ke {p}, {down} server turun"]},
    {if:{scope:"issg"},t:["ISSG {p} pemain di {up2} server aktif"]}
  ];

  // ISSG Newswire. level: FLASH (merah/amber berkedip 1x) | UPDATE | RECAP
  const NEWS = {
    record_server:{level:"FLASH",t:["{s} cetak record baru: {p} pemain","Pecah telur: {s} sentuh {p}, tertinggi bulan ini","{p}! {s} lewati record lamanya {rec}"]},
    record_issg:{level:"FLASH",t:["ISSG cetak record rentang: {p} pemain","SA-MP Indonesia tembus {p} online","Angka tertinggi baru: {p} pemain serentak"]},
    rank_top3:{level:"FLASH",t:["Guncangan top 3: {s} salip {other}","{s} rebut posisi #{rank} dari {other}","Podium berubah, {s} naik ke #{rank}"]},
    overtake:{level:"UPDATE",t:["{s} salip {other}, kini #{rank}","{other} tergeser oleh {s}","{s} naik ke #{rank}, unggul {d}"]},
    surge:{level:"UPDATE",t:["{s} lonjak +{d} jadi {p}","{d} pemain serbu {s}","{s} mendadak ramai: +{pct}%"]},
    surge_big:{level:"FLASH",t:["{s} meledak +{d} dalam satu update","Serbuan besar ke {s}: +{pct}%","{s} dari {from} ke {p} sekaligus"]},
    plunge:{level:"UPDATE",t:["{s} turun {d} jadi {p}","{d} pemain keluar dari {s}","{s} melemah {pct}%"]},
    plunge_big:{level:"FLASH",t:["{s} anjlok {d} pemain, bisa jadi restart atau crash","{s} dari {from} ke {p} dalam sekejap","Penurunan tajam di {s}: -{pct}%"]},
    recovery:{level:"UPDATE",t:["{s} bangkit, kembali ke {p}","Pulih dalam {dur}: {s} di {p} lagi","{s} sudah mengejar angka sebelum jatuh"]},
    comeback:{level:"UPDATE",t:["{s} online lagi dengan {p} pemain","{s} kembali setelah {dur}","Server {s} hidup lagi"]},
    offline:{level:"FLASH",t:["{s} offline, terakhir {from} pemain","{s} tidak terbaca sejak {time}","Sinyal {s} hilang"]},
    new_listing:{level:"UPDATE",t:["Pendatang baru terpantau: {s} ({p})","{s} masuk radar ISSG","Listing baru: {s}"]},
    full:{level:"UPDATE",t:["{s} hampir full: {p}/{cap}","Antrean mengintai di {s}, sisa {free} slot","{s} terisi {occ_pct}%"]},
    milestone_up:{level:"UPDATE",t:["{s} tembus {mark} pemain","Level {mark} dilewati {s}","{s} naik kelas ke {mark}+"]},
    milestone_down:{level:"UPDATE",t:["{s} turun ke bawah {mark} pemain","{s} lepas level {mark}","Angka {mark} tidak bertahan di {s}"]},
    streak_up:{level:"UPDATE",t:["{s} hijau {n} update beruntun","Momentum {s}: naik {n}x, +{d}","{s} belum berhenti menanjak"]},
    streak_down:{level:"UPDATE",t:["{s} merah {n} update beruntun","{s} terus terkikis, -{d}","{n} penurunan berturut di {s}"]},
    breadth_up:{level:"RECAP",t:["Pasar hijau: {up} server naik, {down} turun","Mayoritas server menguat","ISSG ramai merata: {up} naik"]},
    breadth_down:{level:"RECAP",t:["Pasar merah: {down} server turun, {up} naik","Pelemahan meluas di ISSG","Mayoritas server menyusut"]},
    concentration:{level:"RECAP",t:["3 server teratas kini pegang {top3}% pemain","Pemain makin ngumpul: top 3 = {top3}%","Peta kekuatan bergeser, top 3 di {top3}%"]},
    vs_yesterday:{level:"RECAP",t:["ISSG {sign}{yPct}% dari jam yang sama kemarin","Dibanding kemarin: {p} vs {from}","Perbandingan harian: {sign}{yPct}%"]},
    prime_open:{level:"RECAP",t:["Prime time dibuka: {p} pemain online","Jam ramai mulai, ISSG di {p}","Malam SA-MP dimulai dengan {p} pemain"]},
    daily_wrap:{level:"RECAP",t:["Rekap hari ini: peak {peak} pukul {time}","Penutup hari: ISSG sempat {peak}, terendah {min}","Hari ini bergerak {min} sampai {peak}"]},
    data_gap:{level:"RECAP",t:["Rekaman terputus {dur}, angka di jeda itu tidak diketahui","Jeda data {dur}","Ada {dur} yang tidak terekam"]},
    went_empty:{level:"UPDATE",t:["{s} kosong setelah sempat {peak}"]},
    revived:{level:"UPDATE",t:["{s} hidup lagi: {now} pemain setelah {hari} hari"]},
    fallen:{level:"FLASH",t:["{s} tinggal {now} dari record {rec}"]},
    abandoned:{level:"RECAP",t:["{n} server resmi terbengkalai minggu ini"]}
  };

  // Perbandingan 2 server: verdict + tale of the tape
  const VS_RULES = [
    {if:{dataThin:true},t:["Data baru {hours} jam. Anggap ini ronde pemanasan, belum final."]},
    {if:{winsA:{min:5}},t:["{a} unggul telak, menang di {winsA} dari {total} kategori.","Berat sebelah: {a} {winsA}, {b} {winsB}."]},
    {if:{sizeGap:{min:3},smallWinsStability:true},t:["{small} kalah jumlah ({ratio}x lipat), tapi lebih stabil dari {big}.","Si kecil {small} mencuri poin: geraknya lebih tenang dari {big}."]},
    {if:{sizeGap:{min:3},smallWinsGrowth:true},t:["{big} masih {ratio}x lebih besar, tapi {small} tumbuh lebih cepat.","Momentum ada di {small}: {smallPct}% lawan {bigPct}%."]},
    {if:{sizeGap:{min:3}},t:["Beda kelas: {big} punya {ratio}x pemain {small}."]},
    {if:{closeRace:true},t:["Duel ketat: selisih cuma {diff} pemain.","Nyaris imbang, {a} dan {b} beda {diff}."]},
    {if:{bothDown:true},t:["Dua-duanya turun; pemenangnya yang turunnya lebih sedikit: {less}."]},
    {if:{},t:["{a} menang {winsA} kategori, {b} menang {winsB}."]}
  ];

  // SERVER WATCH (terbengkalai) - data verbatim dari brief.
  const WATCH_RULES = [
   {if:{cls:"KOSONG",peak:0},t:["{s}: 0 pemain selama {jam} jam rekaman. Server nyala, {slot} slot menunggu.","Lampu menyala, kursi kosong: {slot} slot, peak 0 dalam {jam} jam.","Belum ada satu pun pemain terekam di {s} selama {jam} jam."]},
   {if:{cls:"KOSONG",peak:{min:1,max:5}},t:["Sempat ada yang mampir (peak {peak}), tapi rata-ratanya {avg}.","{s} sesekali diketuk: paling ramai {peak} pemain.","Peak cuma {peak} dalam {jam} jam. Belum ada yang menetap."]},
   {if:{cls:"KOSONG",peak:{min:6}},t:["Pernah {peak} pemain, sekarang rata-rata {avg}. Keramaiannya tidak menetap.","{s} sempat hidup sampai {peak}, lalu sepi lagi."]},
   {if:{cls:"DEV"},t:["{s} berlabel pengembangan. Sepinya wajar, belum dihitung terbengkalai.","Masih tahap dev/beta: avg {avg}, peak {peak}.","Menunggu rilis? {s} tercatat {now} pemain."]},
   {if:{cls:"KRITIS"},t:["Napas tipis: rata-rata {avg}, peak {peak}.","{s} masih bertahan dengan segelintir pemain (avg {avg}).","Butuh pemicu: {now} pemain dari {slot} slot."]},
   {if:{cls:"KRITIS",daypart:"subuh"},t:["{now} pemain di jam subuh. Nilai lagi nanti malam (avg {avg}).","Jam tidur memang sepi; peak-nya {peak}."]},
   {if:{cls:"BEKAS RAMAI"},t:["Dulu tembus {rec}, sekarang {now}.","{s} tinggal {now} dari record {rec}.","Jarak dari masa jayanya: {rec} ke {now}."]},
   {if:{cls:"TERBENGKALAI"},t:["{hari} hari tanpa keramaian, peak {peak}. Masih online, seperti ditinggal.","{s} menyala {hari} hari tanpa penghuni.","Seminggu lebih kosong: {slot} slot tidak terpakai."]},
   {if:{cls:"TERBENGKALAI",hari:{min:30}},t:["Sebulan lebih kosong ({hari} hari). Entah owner masih memantau.","{hari} hari sunyi, server masih menyala."]},
   {if:{cls:"HILANG"},t:["Tidak terbaca {hari} hari. Bisa jadi tutup atau pindah IP.","{s} lepas dari radar sejak {last}.","Terakhir terlihat {last}."]},
   {if:{cls:"HILANG",rec:{min:30}},t:["Server yang pernah {rec} pemain kini hilang {hari} hari.","{s}, record {rec}, tidak muncul sejak {last}."]}
  ];
  const WATCH_HEADLINES = ["{n} dari {total} server nyaris tanpa pemain","{slot} slot SA-MP menganggur","Separuh daftar, {share}% pemain: potret server kosong"];
  // Headline ketiga hanya jika n/total antara 40% dan 60%.

  const WEATHER_RULES = [
   {if:{rainPct:0,days:{min:30}},t:["{s} belum sekali pun terekam hujan dalam {days} hari. Payung boleh dijual.","{days} hari tanpa setetes hujan di {s}."]},
   {if:{rainPct:0,days:{min:7}},t:["{s} kering total selama {days} hari rekaman.","Belum ada hujan di {s} ({days} hari)."]},
   {if:{rainPct:{min:30}},t:["{s} langganan basah: {rain}% waktunya hujan.","Di {s}, {rain}% waktu rekaman turun hujan."]},
   {if:{firstRain:true},t:["Akhirnya hujan juga di {s} setelah {days} hari.","{s} pecah kemarau {days} hari."]},
   {if:{frozen:true,days:{min:3}},t:["Langit {s} tidak ganti selama {days} hari.","Cuaca di {s} disetel permanen ({days} hari)."]},
   {if:{rare:"sandstorm"},t:["Badai pasir terekam di {s}.","{s} lagi diterjang badai pasir."]},
   {if:{rare:"fog"},t:["{s} diselimuti kabut.","Jarak pandang tipis: kabut di {s}."]},
   {if:{rare:"odd"},t:["Langit {s} pakai ID di luar standar. Warnanya bisa aneh.","{s} punya langit yang tidak ada di GTA biasa."]},
   {if:{scope:"issg",rainPct:{max:1}},t:["Prakiraan ISSG: {pct}% pemain tidak kehujanan.","SA-MP Indonesia lagi kemarau: hujan cuma dirasakan {n} pemain."]},
   {if:{scope:"issg"},t:["{rain}% pemain ISSG sedang kehujanan.","Hujan mengguyur server berisi {n} pemain."]}
  ];
  const CLOCK_RULES = [
   {if:{clock:"sync"},t:["Jam di {s} ikut WIB. Malam di sana, malam di sini.","{s} sinkron dengan jam asli."]},
   {if:{clock:"day"},t:["Di {s} matahari tidak terbenam: selalu {jam}.00.","{s}, kota siang abadi ({days} hari)."]},
   {if:{clock:"night"},t:["{s} selalu malam, jam {jam}.00 terus.","Lembur permanen di {s}: tidak pernah pagi."]},
   {if:{clock:"own"},t:["{s} punya zona waktu sendiri.","Jam {s} jalan dengan iramanya sendiri."]}
  ];
  const AGE_RULES = [
   {if:{birthdayIn:0},t:["Hari ini {s} genap {age} tahun terdaftar.","{age} tahun untuk {s} di daftar server."]},
   {if:{birthdayIn:{min:1,max:14}},t:["{n} hari lagi {s} genap {age} tahun terdaftar.","{s} menuju {age} tahun, tinggal {n} hari."]},
   {if:{ageDays:{min:365}},t:["{s} sudah terdaftar sejak {tgl}. Veteran.","Pemain lama pasti kenal: {s}, terdaftar {tgl}."]},
   {if:{ageDays:{max:30},players:{min:50}},t:["Baru {n} hari terdaftar, {s} sudah ramai.","Pendatang panas: {s}."]},
   {if:{ageDays:{max:30},players:0},t:["{s} baru {n} hari dan masih menunggu pemain pertama.","Server baru, kursi masih kosong."]}
  ];
  const LIFE_RULES = [
   {if:{wake:{max:10}},t:["{s} bangunnya pagi: sudah separuh ramai jam {jam}.00."]},
   {if:{wake:{min:17}},t:["{s} tipe kalong, baru hidup jam {jam}.00."]},
   {if:{ping:{min:150}},t:["Median ping {ping} ms di {s}: servernya terasa jauh.","{s} agak berat koneksinya (ping {ping})."]},
   {if:{newShare:{min:50}},t:["{pct}% penghuni {s} masih berskor awal.","{s} lagi banyak wajah baru ({pct}%)."]},
   {if:{engineMoved:true},t:["{s} pindah mesin dari {old} ke {new}."]},
   {if:{eventOn:true},t:["{s} pasang tema {event}. Kita lihat efeknya.","Event terpantau di {s}: {event}."]},
   {if:{slogan:true},t:["{tag} dipakai {n} server sekaligus."]}
  ];

  const CARD_HELP = {
    quality: "Artinya apa: makin penuh rekaman, makin bisa dipercaya angka di kartu lain.",
    availability: "Artinya apa: ini catatan server hidup atau mati selama data terekam.",
    position: "Artinya apa: posisi pemain sekarang dibanding ramai-sepinya sendiri.",
    momentum: "Artinya apa: arah gerak pemain dalam rentang ini, naik atau turun.",
    alert: "Artinya apa: perubahan mendadak yang perlu dicek, bukan vonis penyebab.",
    average: "Artinya apa: angka tengah yang jadi patokan wajar untuk server ini.",
    high: "Artinya apa: angka tertinggi di rentang ini dan jaraknya ke record bulanan.",
    low: "Artinya apa: titik paling sepi yang pernah dicapai di rentang ini.",
    peak: "Artinya apa: jam ketika pemain paling banyak berkumpul.",
    volatility: "Artinya apa: seberapa sering dan besar angka naik-turun.",
    direction: "Artinya apa: apakah gerakannya konsisten atau bolak-balik.",
    capacity: "Artinya apa: seberapa penuh slot server yang dilaporkan.",
    share: "Artinya apa: porsi server ini dari seluruh pemain ISSG.",
    drivers: "Artinya apa: server mana yang paling menarik kenaikan atau penurunan total.",
    concentration: "Artinya apa: seberapa terpusat pemain di beberapa server teratas.",
    health: "Artinya apa: skor gabungan dari tren, kestabilan, keramaian, dan uptime.",
  };

  // ---------- Helper ----------

  function fnv1a(text) {
    const input = String(text == null ? "" : text);
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function fillTemplate(template, data) {
    if (typeof template !== "string") {
      return null;
    }
    let missing = false;
    const filled = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
      const value = data ? data[key] : undefined;
      if (value === undefined || value === null || value === "") {
        missing = true;
        return match;
      }
      if (typeof value === "number" && !Number.isFinite(value)) {
        missing = true;
        return match;
      }
      return String(value);
    });
    if (missing || /[{}]/.test(filled)) {
      return null;
    }
    if (/(^|[^A-Za-z])(NaN|undefined|Infinity)([^A-Za-z]|$)/.test(filled)) {
      return null;
    }
    return filled;
  }

  function conditionMatches(value, condition) {
    if (Array.isArray(condition)) {
      return condition.some((item) => conditionMatches(value, item));
    }
    if (condition && typeof condition === "object") {
      const num = Number(value);
      if (!Number.isFinite(num)) {
        return false;
      }
      if (condition.min !== undefined && num < Number(condition.min)) {
        return false;
      }
      if (condition.max !== undefined && num > Number(condition.max)) {
        return false;
      }
      return true;
    }
    if (typeof condition === "boolean") {
      return value === condition;
    }
    return value === condition;
  }

  function ruleMatches(rule, facts) {
    const cond = rule && rule.if ? rule.if : {};
    const keys = Object.keys(cond);
    for (const key of keys) {
      if (!conditionMatches(facts ? facts[key] : undefined, cond[key])) {
        return false;
      }
    }
    return true;
  }

  function scoreRule(rule) {
    return rule && rule.if ? Object.keys(rule.if).length : 0;
  }

  function selectRules(rules, facts) {
    const matched = [];
    (rules || []).forEach((rule, index) => {
      if (ruleMatches(rule, facts)) {
        matched.push({ rule, index, score: scoreRule(rule) });
      }
    });
    if (!matched.length) {
      return [];
    }
    const best = Math.max(...matched.map((item) => item.score));
    return matched.filter((item) => item.score === best).sort((a, b) => a.index - b.index);
  }

  function pickText(rule, seed, data, salt) {
    const variants = (rule && rule.t) || [];
    const valid = variants.map((template) => fillTemplate(template, data)).filter((text) => text !== null);
    if (!valid.length) {
      return null;
    }
    const index = fnv1a(`${seed}|${salt || ""}`) % valid.length;
    return valid[index];
  }

  function renderRules(rules, facts, data, seed, salt) {
    const candidates = selectRules(rules, facts).filter((item) => {
      return (item.rule.t || []).some((template) => fillTemplate(template, data) !== null);
    });
    if (!candidates.length) {
      return null;
    }
    const chosen = candidates[fnv1a(`${seed}|${salt || ""}`) % candidates.length];
    return pickText(chosen.rule, seed, data, `${salt || ""}|t`);
  }

  function findCardRule(cardKey, facts) {
    const rules = CARD_RULES.filter((rule) => rule.card === cardKey);
    const candidates = selectRules(rules, facts);
    return candidates;
  }

  function renderCardFactText(cardKey, facts, data, seed) {
    const candidates = findCardRule(cardKey, facts);
    for (const candidate of candidates) {
      const variants = (candidate.rule.t || []);
      const valid = variants.map((template) => fillTemplate(template, data)).filter((text) => text !== null);
      if (valid.length) {
        return valid[fnv1a(`${seed}|fact`) % valid.length];
      }
    }
    return null;
  }

  function pickTwist(facts, data, seed, usedTwists) {
    const used = usedTwists instanceof Set ? usedTwists : new Set(usedTwists || []);
    const candidates = selectRules(TWISTS, facts).filter((item) => !used.has(item.rule.id));
    for (const candidate of candidates) {
      const variants = (candidate.rule.t || []);
      const valid = variants.map((template) => fillTemplate(template, data)).filter((text) => text !== null);
      if (valid.length) {
        used.add(candidate.rule.id);
        return valid[fnv1a(`${seed}|twist`) % valid.length];
      }
    }
    return null;
  }

  function pickTwistRule(facts, data, seed) {
    const candidates = selectRules(TWISTS, facts);
    for (const candidate of candidates) {
      const valid = (candidate.rule.t || []).map((template) => fillTemplate(template, data)).filter((text) => text !== null);
      if (valid.length) {
        return { id: candidate.rule.id, text: valid[fnv1a(`${seed}|twist`) % valid.length] };
      }
    }
    return null;
  }

  /**
   * Susun teks kartu: [kalimat fakta berisi angka] + [maksimal 1 TWIST].
   * oldVariants/oldData = INSIGHT_COPY lama sebagai cadangan (skor 0).
   */
  function renderCard(options) {
    const {
      cardKey,
      facts,
      data,
      seed,
      valueText,
      rangeLabel,
      oldVariants,
      oldData,
      usedTwists,
    } = options || {};
    const factData = data || {};
    let fact = renderCardFactText(cardKey, facts || {}, factData, seed);
    if (!fact) {
      const validOld = (oldVariants || []).map((template) => fillTemplate(template, oldData || {})).filter((text) => text !== null);
      const numbered = validOld.find((text) => /\d/.test(text));
      if (numbered) {
        fact = numbered;
      } else {
        const anyOld = validOld[fnv1a(`${seed}|old`) % Math.max(1, validOld.length)] || "";
        fact = `${valueText || "-"} dalam ${rangeLabel || "rentang ini"}.${anyOld ? " " + anyOld : ""}`;
      }
    }
    const twist = pickTwist(facts || {}, factData, seed, usedTwists);
    const text = twist ? `${fact} ${twist}` : fact;
    if (!/\d/.test(text)) {
      return `${valueText || "-"} dalam ${rangeLabel || "rentang ini"}. ${text}`;
    }
    return text;
  }

  function renderHeadline(facts, data, seed) {
    return renderRules(HEADLINE_RULES, facts || {}, data || {}, seed, "headline");
  }

  function renderNews(type, data, seed) {
    const entry = NEWS[type];
    if (!entry) {
      return null;
    }
    const variants = (entry.t || []).map((template) => fillTemplate(template, data || {})).filter((text) => text !== null);
    if (!variants.length) {
      return null;
    }
    return variants[fnv1a(`${seed || type}|${type}`) % variants.length];
  }

  function renderVs(facts, data, seed) {
    return renderRules(VS_RULES, facts || {}, data || {}, seed || "vs", "vs");
  }

  function renderWatch(facts, data, seed) {
    return renderRules(WATCH_RULES, facts || {}, data || {}, seed || "watch", "watch");
  }

  function renderWeather(facts, data, seed) {
    return renderRules(WEATHER_RULES, facts || {}, data || {}, seed || "weather", "weather");
  }

  function renderClock(facts, data, seed) {
    return renderRules(CLOCK_RULES, facts || {}, data || {}, seed || "clock", "clock");
  }

  function renderAge(facts, data, seed) {
    return renderRules(AGE_RULES, facts || {}, data || {}, seed || "age", "age");
  }

  function renderLife(facts, data, seed) {
    return renderRules(LIFE_RULES, facts || {}, data || {}, seed || "life", "life");
  }

  function renderWatchHeadline(data, seed, ratio) {
    const candidates = [WATCH_HEADLINES[0], WATCH_HEADLINES[1]];
    const numericRatio = Number(ratio);
    if (Number.isFinite(numericRatio) && numericRatio >= 0.4 && numericRatio <= 0.6) {
      candidates.push(WATCH_HEADLINES[2]);
    }
    const valid = candidates.map((template) => fillTemplate(template, data || {})).filter((text) => text !== null);
    if (!valid.length) {
      return null;
    }
    return valid[fnv1a(`${seed || "watch"}|watch-headline`) % valid.length];
  }

  const api = {
    CARD_RULES,
    TWISTS,
    HEADLINE_RULES,
    NEWS,
    VS_RULES,
    WATCH_RULES,
    WATCH_HEADLINES,
    WEATHER_RULES,
    CLOCK_RULES,
    AGE_RULES,
    LIFE_RULES,
    CARD_HELP,
    fnv1a,
    fillTemplate,
    conditionMatches,
    ruleMatches,
    scoreRule,
    selectRules,
    renderRules,
    renderCard,
    renderCardFactText,
    renderHeadline,
    renderNews,
    renderVs,
    renderWatch,
    renderWatchHeadline,
    renderWeather,
    renderClock,
    renderAge,
    renderLife,
    pickTwist,
    pickTwistRule,
    findCardRule,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SampStory = api;
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
