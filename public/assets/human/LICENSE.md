# Körpermodell – Herkunft und Lizenz

Abgeleitet aus dem MakeHuman-Basismesh **hm08** und MakeHuman-Targets
(Repository makehumancommunity/makehuman, Verzeichnis makehuman/data).

Lizenz: **CC0 1.0** – „This asset was explicitly released as CC0 in september 2020“ (Vermerk in jeder Quelldatei).
Offizielle Lizenzseite: https://static.makehumancommunity.org/about/license.html
Namensnennung ist nicht erforderlich; sie erfolgt hier freiwillig.
Copyright-Inhaber zum Zeitpunkt der Freigabe: Data Collection AB, Joel Palmius, Jonas Hauquier.

Zusätzlich: Standard-Skelett `default.mhskel` und Gewichte `default_weights.mhw` (beide „license“: „CC0“) –
Arm-Gewichte, Schulter-/Handgelenkspunkte für eine entspannte Armhaltung, Kniegelenkpunkte (Größenvergleich) und ein
vereinfachtes Skelett (21 Knochen, Gelenkpunkte und Skinning-Gewichte, je Vertex 4 Einflüsse) für Posen/Animation.

Bearbeitung: Körpergruppe gefiltert, männliche Ausgangsform (Ethnien je 1/3, jung) eingebacken,
Targets auf Körper-Vertices reduziert und int16-quantisiert (scripts/build-human-assets.mjs).

## Verwendete Quelldateien (SHA-256)

- `3dobjs/base.obj` 8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c
- `targets/macrodetails/african-male-young.target` 894abc1fbb3d28543a51fef16f89d5d4bdf9aa2e1534413339811a3d47818b7d
- `targets/macrodetails/asian-male-young.target` ed2e8c191cb6b87b4a2d97c80486acb2604fa549316c7aa2a738a5d5a14334dc
- `targets/macrodetails/caucasian-male-young.target` 70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5
- `targets/macrodetails/african-male-old.target` 59ec94956b3525dbb30238d1239b2bce52adc3bfae091f12cd85d2570aa1933c
- `targets/macrodetails/asian-male-old.target` 36dc5a3a135ded33885e814806b0e3668ca5bf44bddcebdee48ae75ae68bc3d3
- `targets/macrodetails/caucasian-male-old.target` b0d2b1d58cba0358af59833740e70229265f7da1c20a11240f4123b7192cfd6d
- `targets/macrodetails/universal-male-young-minmuscle-minweight.target` 3af713db636eb41f32af5010981bad30efe743a3ab1d4a61c619c664b610a51a
- `targets/macrodetails/universal-male-young-minmuscle-averageweight.target` aa2bd57c3d82cbcbaee3f35e75c7d03952bbb9624003d7ee6f1aa50e04bfa5ba
- `targets/macrodetails/universal-male-young-minmuscle-maxweight.target` 14580444f1480b1c6b396973f8c040cc36e5ca8914addf17d11c5a023a958de2
- `targets/macrodetails/universal-male-young-averagemuscle-minweight.target` fac0d53b7051f4d1f06230d0b419e916eb5bae5ce67c031a9998fdde05229755
- `targets/macrodetails/universal-male-young-averagemuscle-averageweight.target` 4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249
- `targets/macrodetails/universal-male-young-averagemuscle-maxweight.target` 3e77ff5a07a9b870db5226507e1cf8a295f0e09c109fb72142770f5f50427b5e
- `targets/macrodetails/universal-male-young-maxmuscle-minweight.target` 5873f11edc96fde72a79ec35fa1d292a6a1a594b5eadfd82d59faf48834561de
- `targets/macrodetails/universal-male-young-maxmuscle-averageweight.target` c171ff9cc95e96273beb3e3b1969a01988c2d4982ebc6fe04bf81cf72ee3b295
- `targets/macrodetails/universal-male-young-maxmuscle-maxweight.target` 95392741389537889a37dc67a7d8453c93b30f27131e3e622bee3f30d1d8738c
- `targets/macrodetails/universal-male-old-minmuscle-minweight.target` 2d2f1bc78b1ac1f87adcf4e632a58bfb1237ab1f4b8b5527f2e6907d38b2364d
- `targets/macrodetails/universal-male-old-minmuscle-averageweight.target` 761fbb7b920b2ebf0d00c94b5743709bc90a5a2a0410fe3d57dea34c99715751
- `targets/macrodetails/universal-male-old-minmuscle-maxweight.target` 57ba4273844dfbf03b5548059b577901502354845f30389d9f4b083689b636a2
- `targets/macrodetails/universal-male-old-averagemuscle-minweight.target` dd7cae80610fc806b424f0b26d43994060053c9dd15f141001ca4e60479ddd5e
- `targets/macrodetails/universal-male-old-averagemuscle-averageweight.target` 4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249
- `targets/macrodetails/universal-male-old-averagemuscle-maxweight.target` ac49086cf6a33f38fa3e0208c3036d335a70529e22f15f0836244b7c7448c10b
- `targets/macrodetails/universal-male-old-maxmuscle-minweight.target` bfe62f32e70f1e178af19437c0e86af21a68afaaaffd0f255b5679d72545420b
- `targets/macrodetails/universal-male-old-maxmuscle-averageweight.target` 6385a3125af0dbc445b8f2a10100166ba93a7c62ac2d49a13557feb3791f2c74
- `targets/macrodetails/universal-male-old-maxmuscle-maxweight.target` cf232cbd26aff7177ec6e264e0a1024a4bb7696168c8040270f1990711cb1d49
- `targets/macrodetails/height/male-young-averagemuscle-averageweight-minheight.target` 76a79d873dc0820ae336645903591f8e6a8adc69865210a6a66f49908caa810b
- `targets/macrodetails/height/male-young-averagemuscle-averageweight-maxheight.target` 3baacc70187410ebba2b62c56a53775266ab859b7844d47e658d36ee78493621
- `targets/macrodetails/height/male-old-averagemuscle-averageweight-minheight.target` 76a79d873dc0820ae336645903591f8e6a8adc69865210a6a66f49908caa810b
- `targets/macrodetails/height/male-old-averagemuscle-averageweight-maxheight.target` 3baacc70187410ebba2b62c56a53775266ab859b7844d47e658d36ee78493621
- `targets/macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions.target` 7bbd790604c908417ff8ca11e566e3577508d92a4f397a2ace0f89f4cc3aa373
- `targets/macrodetails/proportions/male-young-averagemuscle-averageweight-uncommonproportions.target` 758c0b12e6ba8f1a2b67a884578bae4ad75069a272823adae372e08041bd02c6
- `targets/macrodetails/proportions/male-old-averagemuscle-averageweight-idealproportions.target` d9452857903d18a2100ca26105d5a61083e7064fbe16f035863446728755ec20
- `targets/macrodetails/proportions/male-old-averagemuscle-averageweight-uncommonproportions.target` 197ce307060cedf9f9a26a6d67749ec108582c94d661937128e9578713cae0d9
- `targets/measure/measure-shoulder-dist-decr.target` 15034d390da69ce7a3e46dfee0e248d0649bf6fc0bfec575b4cacf48b7a1ba5a
- `targets/measure/measure-shoulder-dist-incr.target` af7394300c91d64fb0b032377aae72e546c778d1d5c00daed88858c04ee9150b
- `targets/measure/measure-upperleg-height-decr.target` fb17a93a653d16b59c20c2e48eac01338e6025f5097484c5c55038213130aee5
- `targets/measure/measure-upperleg-height-incr.target` e532edd028160842297d4acf77ea961cb5a3016e29d6077bc35464ed6a4bd567
- `targets/measure/measure-lowerleg-height-decr.target` 267a461a42209dc1547fba016179646d38f9148fa177867e234b6018a404e98a
- `targets/measure/measure-lowerleg-height-incr.target` b76887923140e6fbf91d3488f10faff33f9ad0269e614061592ba324e9384d7b
- `targets/measure/measure-hips-circ-decr.target` 8a98e80047ab89148d60067aad3b452ce715eadcaf7a1e28402140dd1ac8fb11
- `targets/measure/measure-hips-circ-incr.target` e4294db231dd3283680e6be4b9d3d8d81aa7c575a32f937f8d0751b1ec3d6512
- `rigs/default.mhskel` 99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24
- `rigs/default_weights.mhw` 0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625

## Hauttexturen

Siehe `skins/LICENSE.md`: Texturen der MakeHuman-Community (Asset-Paket „skins02“), je Asset als CC0 ausgewiesen.
Erzeugt mit `scripts/build-human-skins.py`; Geometrie zusätzlich mit Texturkoordinaten aus `3dobjs/base.obj` (CC0).

## Weibliche Variante (hm08-female)

Gleiche Quelle und Lizenz (CC0), weibliche Ausgangsform (Ethnien je 1/3, jung) und weibliche Makro-Targets – nur für
Referenzpersonen im Größenvergleich. Verwendete Quelldateien (SHA-256):

- `3dobjs/base.obj` 8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c
- `targets/macrodetails/african-female-young.target` 92d61eeb3c164b421fd5a7c3537ee45e7e1a51de4d49bf312e19c3df2be1d8fc
- `targets/macrodetails/asian-female-young.target` 095fe79694fa19e1fe98d93009ec116199bd524e081c640351a10eccf2cca1eb
- `targets/macrodetails/caucasian-female-young.target` 118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820
- `targets/macrodetails/african-female-old.target` c165e7caf01aaf45511ebc78a441c8c73ead13231af1a8c6666941345f088b61
- `targets/macrodetails/asian-female-old.target` 1a90cb281df640df55fbce3acd6588f27b28affeb96a7f693f6f038aefc204d8
- `targets/macrodetails/caucasian-female-old.target` 6560982486c4b1a7a0b1d82b0ad3f09770c16b4f87c8f949537dc9cfc941a0b0
- `targets/macrodetails/universal-female-young-minmuscle-minweight.target` 856167f0a03efedd69f91e1cbad065957c8e8fef6acaaaf5b85a32b0f018fa67
- `targets/macrodetails/universal-female-young-minmuscle-averageweight.target` ab588aadac1ce474969f38b3dbc08c2dc081e861a223f70250e5cae135d054a3
- `targets/macrodetails/universal-female-young-minmuscle-maxweight.target` 66600ccaea3d4c54b1427c81f49160a7cbb2794fbcb7a695ec6e6a4743d72364
- `targets/macrodetails/universal-female-young-averagemuscle-minweight.target` e53a4afc87ac2703460a59e8290b1111478aeee5c02ece6735328c1f8c62eb63
- `targets/macrodetails/universal-female-young-averagemuscle-averageweight.target` 4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249
- `targets/macrodetails/universal-female-young-averagemuscle-maxweight.target` 3648e7f9b34d947726161b563b90ba92b29860bac4c4f82aea3cec37bad2bb4e
- `targets/macrodetails/universal-female-young-maxmuscle-minweight.target` 05351f0063429f4e1e484501b73997a6fb129b93939db355d108f98d5479fb10
- `targets/macrodetails/universal-female-young-maxmuscle-averageweight.target` 2e56b09b44a8497b927585447fdaac5ea7293521d1f3a3df1059495873c53f4e
- `targets/macrodetails/universal-female-young-maxmuscle-maxweight.target` 1b4600abf475b517db2379338a4d36a5f77fb1ad94fd0b210451bfeaa9e7e9b6
- `targets/macrodetails/universal-female-old-minmuscle-minweight.target` 806f995cb9356c70645da92a6b64dddbd8de9ac5480420f64b6d1a651cff254d
- `targets/macrodetails/universal-female-old-minmuscle-averageweight.target` 89c2756e3abacf3d2fb9fae1cc05e68c3e0a244ba2ff244a1f3831da5897a26b
- `targets/macrodetails/universal-female-old-minmuscle-maxweight.target` 788850da7e8e75f74f37003a91473270d84a6e599b5851ed7a6fecafff8fdbd8
- `targets/macrodetails/universal-female-old-averagemuscle-minweight.target` ebb291456482aab827ca0d0bb3928553b422ee0fc6900ae9c9d5fa75195dc23a
- `targets/macrodetails/universal-female-old-averagemuscle-averageweight.target` 4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249
- `targets/macrodetails/universal-female-old-averagemuscle-maxweight.target` c7ff884ece15a4ea161bf9843c9668261e486135aa4c408ecc88dd7e5bc366b2
- `targets/macrodetails/universal-female-old-maxmuscle-minweight.target` 453f066a5972f59f40b238bc7d9e6ea68e96d0f1e49cf28f486c3c8c674c192b
- `targets/macrodetails/universal-female-old-maxmuscle-averageweight.target` c8ab63d583bd1bcf75a3bbbd6b5e43ee30782a704584ea01a3aecbfec510dc42
- `targets/macrodetails/universal-female-old-maxmuscle-maxweight.target` 11549de05d8ab39daee36ca692a56a737f3778006a89684c56f70208c2e7c452
- `targets/macrodetails/height/female-young-averagemuscle-averageweight-minheight.target` 375857dff927f67da53786fc5ac0545c473f4959e3b326727b6b91f49ebdd2e3
- `targets/macrodetails/height/female-young-averagemuscle-averageweight-maxheight.target` 3baacc70187410ebba2b62c56a53775266ab859b7844d47e658d36ee78493621
- `targets/macrodetails/height/female-old-averagemuscle-averageweight-minheight.target` 9f2c08a5fd89815d9ae523b4965261064d79e78aad50eb9a8fa731c79ec40540
- `targets/macrodetails/height/female-old-averagemuscle-averageweight-maxheight.target` 4e234a5b0237ab258b83aabe5ac3706536ba56543d0281d75db1a938dda0c646
- `targets/macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions.target` 0a3bd099b7a88150d56d68b69c07d3d3538cb57279e0e775d13f19d3dc3e339d
- `targets/macrodetails/proportions/female-young-averagemuscle-averageweight-uncommonproportions.target` e882dfd6d2f2945c4b7b47cc22172ac0ea7837cad1c81f0e43169f7cc3d34a54
- `targets/macrodetails/proportions/female-old-averagemuscle-averageweight-idealproportions.target` d2efe289a062817d79ed8fa94bd52f3b947c7e81395703354e7fc185950ae7fa
- `targets/macrodetails/proportions/female-old-averagemuscle-averageweight-uncommonproportions.target` e882dfd6d2f2945c4b7b47cc22172ac0ea7837cad1c81f0e43169f7cc3d34a54
- `targets/measure/measure-shoulder-dist-decr.target` 15034d390da69ce7a3e46dfee0e248d0649bf6fc0bfec575b4cacf48b7a1ba5a
- `targets/measure/measure-shoulder-dist-incr.target` af7394300c91d64fb0b032377aae72e546c778d1d5c00daed88858c04ee9150b
- `targets/measure/measure-upperleg-height-decr.target` fb17a93a653d16b59c20c2e48eac01338e6025f5097484c5c55038213130aee5
- `targets/measure/measure-upperleg-height-incr.target` e532edd028160842297d4acf77ea961cb5a3016e29d6077bc35464ed6a4bd567
- `targets/measure/measure-lowerleg-height-decr.target` 267a461a42209dc1547fba016179646d38f9148fa177867e234b6018a404e98a
- `targets/measure/measure-lowerleg-height-incr.target` b76887923140e6fbf91d3488f10faff33f9ad0269e614061592ba324e9384d7b
- `targets/measure/measure-hips-circ-decr.target` 8a98e80047ab89148d60067aad3b452ce715eadcaf7a1e28402140dd1ac8fb11
- `targets/measure/measure-hips-circ-incr.target` e4294db231dd3283680e6be4b9d3d8d81aa7c575a32f937f8d0751b1ec3d6512
- `rigs/default.mhskel` 99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24
- `rigs/default_weights.mhw` 0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625
