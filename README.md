# 99 dienos miške

Naršyklinis 3D išgyvenimo žaidimas. Atsitiktinis baigtinis miškas, 5 minučių paros (3 min. dienos, 2 min. nakties), dinamiška laužo teritorija, audros ir šaltis, ištekliai, tobulinami įrankiai, gamybos stalas, tvoros, vartai ir bokštai, sėklos, plėšrūnai ir naktiniai laukinių žmonių užpuolimai. Tikslas – surinkti radijo dalis, išsikviesti pagalbą ir atlaikyti paskutinę apgultį; po jos galima žaisti toliau. Vienas išsaugojimas, mirtis jį panaikina, o rekordas išlieka. Galima žaisti vienam arba su draugais (iki 4 žaidėjų). Meniu pasirenkamas veikėjas (vyras arba moteris) ir sudėtingumas.

## Paleidimas Windows

```powershell
bun install
bun run dev
```

Atidarykite http://127.0.0.1:5180. Nereikia serverio paskyros ar API rakto. Po puslapio perkrovimo galima tęsti iš vieno dabartinio išsaugojimo.

### Valdymas

- W A S D – judėti; Shift – bėgti. Bėgimas eikvoja ištvermę: visiškai išsekęs veikėjas kurį laiką gali tik eiti.
- Tarpas – pašokti (0,9 m; per tvorą neperšoksi).
- Ctrl – atsitūpti, dar kartą Ctrl – atsistoti. Tupintis juda lėčiau, o priešai jį pamato ir užuodžia tik iš perpus mažesnio atstumo. Jau puolantis priešas iš arti nepasimeta. Bėgimas ir šuolis atstoja. Naršyklėje Ctrl+W uždaro kortelę, todėl žaidimas prieš tai paprašo patvirtinti.
- Pelė – dairytis ir kirsti / durti; palaikius mygtuką kartojama kas 0,5 s.
- E – paimti daiktą, atidaryti skrynią, paimti radinį, įdėti kuro į laužą, mesti malką į stalo brėžinį ar lentpjūvę, atidaryti gamybos stalą.
- Q – papildyti arba užkurti laužą, F – sodinti sėklą 2,4 m priešais save. G – išmesti pasirinktą daiktą iš maišo, o pasirinkus 4 – pagamintą statinį. K – grafikos kokybė (Auto / Greita / Aukšta). Aukšta: laužo ir fakelų šviesa matoma iki maždaug 120 m, o laužas ir 4 artimiausi fakelai meta šešėlius. Greita: paprastesni medžiai, mažiau žolės, be šešėlių.
- 1, 2, 3 – kirvis, ietis, maišas. R – pasirinkti kitą kuro vienetą. Pelės ratukas keičia įrankį arba maišo pasirinkimą: vienas piršto judesys – vienas žingsnis. Greitai sukant vaizdą ratukas neveikia, kad ginklas nepasikeistų netyčia.
- 4 – statyba: vietoj maišo matai visus pagamintus statinius ir jų kiekį. Pelės mygtukas pastato pasirinktą, R arba ratukas parenka kitą. Žalias vaizdas – vieta tinka, raudonas – netinka. X – išardyti statinį ir atgauti jį visą. G padeda vieną pasirinktą statinį ant žemės kaip medinę dėžę; ją su E gali paimti bet kuris žaidėjas.
- Prie bokšto kopėčių W – lipti aukštyn, S – žemyn.
- T arba dešinys pelės mygtukas – mesti metamąją ietį. Nepataikiusią ietį galima pasiimti.
- V – pamojuoti, B – parodyti pirštu, Enter – rašyti draugams.
- C – kamera; M – įjungti arba išjungti garsą (veikia ir per pauzę); P / Esc – pauzė. Pauzės meniu rodo visą klavišų sąrašą. Tęsti – P.
- Medžiai yra trijų lygių: paprastas (45 HP, 3 malkos), didelis (90 HP, 4 malkos) ir milžiniškas (135 HP, 5 malkos, auga ne arčiau kaip 150 m nuo laužo). Reikia ne žemesnio lygio kirvio nei medis. Kiekvienas medis dar duoda sėklą, o pasodintas visada užauga paprastas.
- Užgesusį laužą užkuria bet kuris kuras: malka, anglis, degalai ar sėkla. R parenka kurą, Q jį sunaudoja.

### Telefonas

Žaisti galima ir pirštais, telefoną laikant horizontaliai. Pastačius jį vertikaliai žaidimas sustoja. Valdymo būdas pasirenkamas pagal tai, ar paskutinį kartą liestas ekranas, ar spausta pelė.

- Kairė ekrano pusė – vairalazdė: ji atsiranda ten, kur padedi nykštį. Išstumtas už žiedo nykštys reiškia bėgimą.
- Dešinė pusė – brauk, kad dairytumeisi.
- Didysis mygtukas – kirsti, durti arba statyti. Laikant smūgiai kartojasi, o braukiant kartu sukasi vaizdas.
- „Šokti“ ir „Tupėti“ matomi visada. „Paimti“ (arba „Atidaryti“, „Įmesti“, „Gaminti“, „Padėti“), „Į laužą“, „Sodinti“ ir „Ardyti“ atsiranda tik tada, kai veiksmas galimas. „Išmesti“ matomas rankoje laikant maišą arba statinį.
- „Mesti“ matomas, kai turi metamųjų iečių. Žaidžiant su draugais viršuje yra mygtukai pamojuoti, parodyti pirštu ir rašyti.
- Maišas atsidaro palietus trečią langelį: ten pasirenkamas kuras. Pasirinktą kurą rodo ir mygtukas „Į laužą“.
- Kamera, grafikos kokybė ir garsas yra pauzės meniu.

Mygtukas „Visas ekranas“ yra pradžios meniu, žaidime ir pauzės meniu, taip pat ir kompiuteryje. Jei naršyklė viso ekrano neleidžia, mygtukas paaiškina, kaip žaidimą pridėti prie pradžios ekrano.

Išbandyti telefone tame pačiame Wi-Fi tinkle: `bun run dev:phone`, tada telefone atidaryti parodytą „Network“ adresą. Per http naršyklė neleidžia WebGPU, todėl telefonas naudos WebGL 2; WebGPU ir prisijungimui prie draugo kambario reikia https.

### Gamyba ir statyba

- Šalia laužo stovi permatomas gamybos stalo brėžinys. Įmesk į jį 15 malkų (E) ir atsiras stalas su lentpjūve.
- Lentpjūvė iš 1 malkos padaro 2 lentas. Lentos kaupiasi prie stalo ir yra bendros visiems žaidėjams.
- Prie stalo spausk E, tada klavišą iš skaičių eilės: 1–9, 0 arba - (brūkšnelį). Receptai išdėstyti ta pačia tvarka:

| Daiktas | Kaina | Ką daro |
|---|---|---|
| Aukšta tvora (3 m) | 12 lentų | Niekas jos neperlipa ir nepralaužia, smūgiai pro ją nepraeina. Gretimų tvorų galai susijungia. |
| Fakelas | 2 lentos ir 1 anglis | Šviečia visada, bet priešų nestabdo. |
| Bokštas (4 m) | 24 lentos | Žvėrys viršuje nepasiekia. Laukiniai žmonės užlipa kopėčiomis ir puola viršuje. |
| Vartai (3 m) | 16 lentų | Atsidaro, kai žaidėjas prieina arčiau kaip 2,6 m, ir patys užsidaro. Priešai jų neatidaro, bet pro atidarytus prabėga. |
| Spąstai | 4 lentos ir 2 kaulai | Sužeidžia užlipusį priešą (34). Susidėvi po 5 kartų. |
| Pavojaus varpas | 8 lentos ir 1 radijo detalė | Suskamba ir parodo kryptį, kai medžiojantis priešas priartėja iki 30 m. |
| Šiltas kailis | 4 kailiai | Naktį šaltis atima perpus mažiau sveikatos. |
| Metamosios ietys (3 vnt.) | 2 lentos ir 1 kaulas | Pasiekia priešą iš toli (30 žalos). Pataikiusi ietis sulūžta. |
| Kailio šarvai | 4 kailiai ir 1 kaulas | Kandžiai, smūgiai ir akmenys atima 25 % mažiau sveikatos. Nuo šalčio nesaugo. |
| Kailinis krepšys | 4 kailiai | 3 papildomos vietos bet kurio lygio maiše. |
| Kailiniai batai | 3 kailiai | Priešai pamato ir užuodžia iš 25 % mažesnio atstumo. Tupint poveikis sudedamas. |

- Šiltą kailį, šarvus, krepšį ir batus kiekvienas žaidėjas pasigamina po vieną kartą ir nešioja iki žaidimo pabaigos.

- Vartai jungiasi su tvoromis. Norėdamas juos įstatyti į baigtą aptvarą, išardyk vieną tvorą (X) ir toje vietoje statyk vartus: jie patys tiksliai įsistato į tarpą.
- Tvora, vartai ir bokštas statomi ne arčiau kaip 6,2 m nuo laužo, fakelas – 2,2 m.

### Vietos miške ir grobis

- Kiekviename miške yra 7 ypatingos vietos, tarp jų namelis, ola, lėktuvas, stiebas ir laukinių žmonių stovykla. Dieną jas iš toli rodo dūmų stulpas, naktį – jo švytėjimas. Kai vieta apiplėšta, dūmai dingsta.
- Kiekvienoje vietoje yra skrynia su radijo detale ir antra skrynia su kitu radiniu.
- Vilkai ir meškos palieka kailių, žmonės – kaulų, milžinai ir vadas – dar ir radijo detalę. Grobis užima vietą maiše ir po paros dingsta.

### Radijas ir paskutinė apgultis

- Prie laužo stovi sugedęs radijas. Įdėk į jį 4 detales (E).
- Nuo 30 dienos sutaisytu radiju galima kviesti pagalbą. Kitą naktį prasideda apgultis: trys priešų bangos. Niekam nekvietus ji ateina 99 naktį.
- Ryte po apgulties atvyksta pagalba. Tada gali baigti arba žaisti toliau be pabaigos.

### Laužas, šaltis ir audros

- Saugios teritorijos kraštą rodo žarijų žiedas ant žemės. Kai kuro mažėja, žiedas traukiasi.
- Naktį šalta net ir degant laužui: kas yra už žarijų žiedo, netenka 0,4 sveikatos per sekundę ir gali sušalti. Žiedo viduje sveikata nuo šalčio nemažėja. Dieną šalta tik per audrą, kai laužas užgesęs. Fakelai nešildo.
- Audra kyla maždaug 4 dienas iš 10, ne anksčiau kaip 2 dieną, ir trunka 50–90 s. Lyja, vėjas lanksto medžius, matoma prasčiau, o laužas kurą degina iki 3 kartų greičiau. Audrų laiką lemia miško seed.

### Žaidimo skaičių keitimas

Sudėtingumo lygiai, priešų sveikata ir žala, ginklų galia, paros trukmė, žaidėjo sveikata, kuro laikas, receptai, šaltis, audros ir užpuolimų dydis yra viename faile: src/config.ts. Pakeitus paros trukmę seni išsaugojimai išlaiko dienos numerį ir paros metą. Bendrame žaidime visų failas turi būti toks pat.

### Žaidimas su draugais

- Vienas žaidėjas spaudžia „Kurti kambarį“ arba, jau žaisdamas, „Pauzė“ → „Pakviesti draugų“. Kambario kodą (6 ženklai) arba nuorodą jis perduoda draugams.
- Kiekvienas meniu pasirenka savo veikėją, ir jį mato visi.
- Draugai meniu įrašo kodą ir spaudžia „Prisijungti“. Visų žaidimo versija turi būti ta pati.
- Miškas, laužas ir dienos bendri. Maišas – kiekvieno savas. Skrynioje rastas įrankio patobulinimas tenka visai komandai. Draugų sužeisti negalima.
- Gaujos ir užpuolikų būriai didėja pagal žaidėjų skaičių.
- Netekęs sveikatos žaidėjas parkrenta. Draugas per 60 s gali jį pakelti: prieik ir spausk E. Kryptį, atstumą ir likusį laiką rodo raudona rodyklė po kompasu, o parkritusiojo vardas matomas ir pro medžius. Nepakeltas žaidėjas grįžta auštant, jei dega laužas. Žaidimas baigiasi, kai niekas nebestovi.
- Bendras žaidimas per pauzę nesustoja. Pasaulis veikia šeimininko naršyklėje ir išsaugomas tik pas jį: kai šeimininkas išeina, žaidimas baigiasi visiems.
- Naršyklės jungiasi tiesiogiai (WebRTC). Kambario kodui rasti naudojamas viešas nemokamas PeerJS serveris. Žaidėjai mato vienas kito IP adresą, kaip ir kitose tiesioginėse jungtyse. Kai kurie griežti įmonių ar mobilieji tinklai tokį ryšį blokuoja.

### Sudėtingumas

Meniu prieš naują žaidimą pasirenkamas lygis. Jis išsaugomas kartu su mišku ir vėliau nesikeičia. Seni išsaugojimai tęsiami sunkiu lygiu. Bendrame žaidime galioja šeimininko pasirinktas lygis.

| Lygis | Metikai | Milžinai | Vadas | Bėgimas |
|---|---|---|---|---|
| Lengvas | ne | ne | tik paskutinėje apgultyje | nevargina |
| Vidutinis | taip | ne | tik paskutinėje apgultyje | eikvoja ištvermę |
| Sunkus | taip | taip | nuo 50 dienos | eikvoja ištvermę |

- Vietoj trūkstamo priešo ateina paprastas laukinis žmogus, todėl būriai visur vienodo dydžio. Atėjęs vietoj milžino ar vado jis turi radijo detalę.
- Vilkai ir meškos visuose lygiuose pradeda nuo pusės sveikatos ir žalos. Kasdien jie stiprėja ir visą jėgą pasiekia 20 dieną.

### Kova ir naktis

- Kiekvienas priešas prieš smūgį užsimoja. Atšok atgal arba smok pirmas: smūgis per užsimojimą nutraukia vilko ar žmogaus ataką. Meškos sustabdyti negalima.
- Pirma ietis visada guli skrynioje 34–44 m nuo laužo. Kryptį parodo žinutė žaidimo pradžioje.
- Naktį vilkų gaujos medžioja kas 38–62 s, dieną rečiau. Plėšrūnai atsiranda ne arčiau kaip 150 m nuo bet kurio žaidėjo ir ateina pėdsakais. Kol visi žaidėjai yra žarijų žiede, gyvūnai laikosi maždaug 20 m nuo jo. Kas išeina už žiedo, tą jie puola. Laukiniai žmonės ugnies nebijo.
- Nuo 3 dienos naktimis ateina pavieniai laukiniai žmonės, kas 5 dieną – būrys: pradžioje 2, vėliau iki 6.
- Nuo 10 dienos ateina metikai: jie mėto akmenis ir per tvorą. Nuo 25 dienos – milžinai, nuo 50 – vadas, šalia kurio kiti puola dažniau. Lengvesniuose lygiuose dalies jų nėra.
- Maždaug viena naktis iš 7 yra ypatinga: kraujo mėnulis (daugiau vilkų, dvigubai kailių), migla arba speigas (dvigubai šalčiau). Apie ją pranešama dieną prieš.
- Kuro laikas: sėkla 20 s, malka 1 min., anglis 2 min., degalai 5 min. Laužas telpa ne daugiau kaip 3 paroms.
- Senas 2 arba 10 minučių parų išsaugojimas perskaičiuojamas: dienos numeris, paros metas ir įranga išlieka.

## Technologijos

Three.js 0.188.0 (WebGPURenderer), @dimforge/rapier3d-compat 0.21.0, PeerJS 1.5.5, Vite 8.4.6 ir TypeScript 6.0.3. Visos versijos užfiksuotos bun.lock. TypeScript 7.1.2 buvo patikrinta, bet šio projekto ESLint integracija jos dar nepalaiko, todėl pasirinkta 6.0.3.

Vaizdą piešia WebGPU. Visos vaizdo plokštės programos (shaders) parašytos TSL kalba, nes GLSL čia neveikia. Laužas yra tikra skysčio simuliacija vaizdo plokštėje: 64×96×64 langelių tinkle skaičiuojamas oro greitis, slėgis, karštis ir dūmai, o liepsna piešiama spinduliais per tūrį. Metodas paimtas iš three.js pavyzdžio [webgpu_volume_fire](https://threejs.org/examples/webgpu_volume_fire.html) (MIT). Naršyklėse be WebGPU žaidimas veikia per WebGL 2, o liepsnos tūrį formuoja triukšmas, ne simuliacija. Reikia vaizdo plokštės: be jos žaidimas rodo tik kelis kadrus per sekundę.

Vilkus ir meškas kuria [procedural-animals](https://github.com/majidmanzarpour/threejs-procedural-animals) (MIT, užfiksuotas konkretus commit). Laukinių žmonių ir veikėjo kūnai, kailiai, kaukolės ir judesiai yra šio projekto procedūrinis kodas.

Medžius augina [ez-tree](https://github.com/dgreenheck/ez-tree) (MIT) iš patch bloko [tree-generator](https://patch.gg/patch/tree-generator); kodas yra src/vendor/ez-tree. Pušies, eglės ir beržo nustatymai (aukštis, šakų kampai, lapų kiekis ir spalva) yra src/render/tree-species.ts. Vėjas perrašytas TSL kalba (src/render/tree-materials.ts). Pasodinta sėkla auga matomai: apie 0,9 m daigas, po paros apie 3 m, po 2 parų apie 7 m, po 3 parų – suaugęs medis, kurį galima kirsti. Iš sėklos atsitiktinai išauga pušis, eglė arba beržas, kiekviena rūšis – trijų formų ir skirtingo dydžio. Rūšis nekeičia medžio tvirtumo ir malkų kiekio. Ją lemia sėklos numeris, vieta ir miško seed, todėl visi žaidėjai mato tą patį medį.

Žaidimo fizika naudoja Rapier charakterio valdiklį, reljefo trimesh ir medžių bei skrynių koliderius. Variklis ir simuliacija atskirti. Pasaulis atkuriamas iš seed; localStorage saugomi tik būsenos pokyčiai, statiniai, veikėjas ir priešai. Tvoras, medžius, radinių vietų sienas ir laužą priešai apeina pagal atstumų lauką (src/domain/barriers.ts, src/domain/distance-field.ts). Gyvūnai apeina ir visą laužo šviesos ratą.

Bendrame žaidime simuliacija vyksta tik šeimininko naršyklėje. Ji 15 kartų per sekundę siunčia būseną, o svečiai siunčia savo padėtį ir veiksmus. Tinklo kodas yra src/net.

Laužo, miško, staugimo, urzgimo, kvėpavimo, širdies ir mosto garsai iškirpti iš įrašų, kurių originalai yra audio-sources (šaltiniai – audio-sources/CREDITS.md). Iškirpti iš naujo: bun run recordings (reikia ffmpeg). Kiti garsai – žingsniai, meškos, žmonės, smūgiai, lentpjūvė, plaktukas, vartai, audra – yra originalūs ir procedūriniai: bun run samples. Failų sąrašas yra src/audio/sound-files.ts. Laužas, staugimas, urzgimas, puolimas ir priešo žingsniai poziciniai; miško fonas, širdies plakimas ir veikėjo garsai – nekryptiniai. Žingsniai girdimi tik tada, kai priešas ar žaidėjas iš tikrųjų juda (src/audio/footfalls.ts). Kai priešas medžioja, miškas nutyla.

## Testai ir build

```powershell
bun run typecheck
bun run lint
bun run test
bun run build
$env:PLAYWRIGHT_CHANNEL='chrome'
$env:PLAYWRIGHT_GPU='1'
bun run e2e
```

Be PLAYWRIGHT_GPU testai tikrina WebGL 2 atsarginį kelią be vaizdo plokštės. Tai lėta, todėl ilgiausias scenarijus gali viršyti laiko ribą. Du skirtukai toje pačioje naršyklėje gali žaisti be interneto: /?test=1&net=tabs (tik testiniame build).

Naršyklės testai kuria atskirą testinį build (dist-test) ir preview serverį 5197 prievade, kad nepertrauktų dev serverio. Jeigu Chrome nėra įdiegta, galima įsidiegti Playwright Chromium komandą bunx playwright install chromium ir nepateikti PLAYWRIGHT_CHANNEL.

## GitHub Pages

GitHub Pages darbo eiga yra .github/workflows/pages.yml. Produkciniai failai dist kataloge. Įkėlus projektą į savo GitHub saugyklą, Settings → Pages → Source pasirinkti GitHub Actions. Šiame darbe nuotolinė saugykla nekuriama, kodas nestumiamas, svetainė nepaskelbiama.
