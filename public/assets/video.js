// Videos from a product picture. Only loaded into use for accounts the server allows (see /api/me
// "video"); for everyone else nothing here appears. The server decides the price; the panel shows it
// live and asks for confirmation before anything is charged.
(function () {
  'use strict';

  const TEXT = {
    en: {
      btn: 'Video', title: 'Make a video', motion: 'Motion', level: 'Quality', length: 'Length', shape: 'Shape',
      sound: 'Background music', note: 'Extra instruction (admin only)',
      m_orbit: 'Turn around', m_push: 'Move closer', m_light: 'Light sweep', m_reveal: 'Reveal', m_spin: 'Turntable', m_float: 'Floating',
      d_orbit: 'The camera circles around the product.', d_push: 'The camera moves in from wide to a close-up.', d_light: 'A band of light glides across the product.', d_reveal: 'Starts on the details, then pulls back to show it all.', d_spin: 'The product spins 360° on a turntable.', d_float: 'The product floats and turns in the air.',
      l_test: 'Test 480p', l_standard: 'Standard 720p', l_premium: 'Premium 1080p',
      s_916: 'TikTok / Reels', s_11: 'Square', s_169: 'Wide', s_34: 'Portrait',
      price: '{c} credits', approx: '≈ {a}–{b} DA', have: 'You have {n} → {m} left', short: 'You need {n} more credits.',
      admin_free: 'Free for admins · cost ≈ ${usd}',
      make: 'Make video', buy: 'Buy credits', cancel: 'Cancel', confirm_title: 'Make this video?',
      confirm_yes: 'Yes, make it', confirm_used: '{c} credits will be used (you will have {m} left).',
      confirm_wait: 'It takes a few minutes. You can leave the page; we will tell you here when it is ready. If it fails, your credits come back.',
      changed: 'The price changed. Please check it and confirm again.',
      mine: 'My videos', making: 'Making your video…', making_hint: 'Usually 2–10 minutes. You can leave this page.',
      failed: 'This video could not be made. Your credits were given back.', download: 'Download', del: 'Delete',
      del_q: 'Delete this video for good?', started: 'Making your video. We will tell you when it is ready.',
      paid_only: 'Videos are for customers who have bought a pack.', play: 'Play while you wait', secs: '{n} s',
      entry_title: 'Make a video', entry_sub: 'From a description, your pictures, or a first and last frame.',
      start: 'Start from', k_text: 'Description', k_refs: 'Your pictures', k_frames: 'First & last frame',
      k_text_hint: 'Describe the scene: the video is made from your words.',
      k_refs_hint: 'Add 1 to 4 pictures (a product, a person, a place). The video keeps what is in them; say what happens below.',
      k_frames_hint: 'The video starts exactly on the first picture and ends on the last one (the last one is optional).',
      prompt: 'Describe the video', prompt_opt: 'Describe the video (optional)',
      ph_text: 'Example: a glass of fresh orange juice on a sunny kitchen table, slow camera move, morning light',
      ph_refs: 'Example: the perfume from picture 1 on wet black stones, slow rain, soft gold light',
      ph_frames: 'Example: the camera slowly moves from the first scene to the second',
      upload: 'Upload', from_mine: 'My pictures', first: 'First frame', last: 'Last frame (optional)', remove: 'Remove',
      pic_n: 'Picture {n}', pick_title: 'Choose one of your pictures', pick_empty: 'No pictures yet.', back: 'Back',
      shape_auto: 'The video keeps the shape of the picture.', auto: 'auto',
      need_prompt: 'Please describe the video in a few words.', need_pic: 'Add at least one picture.', need_first: 'Add the first frame.',
      reading: 'Preparing the picture…',
      sw_images: 'Images', sw_video: 'Video', studio_title: 'Video studio', tab_make: 'Make a video', tab_mine: 'My videos', image_studio: 'Image studio',
      no_videos: 'No videos yet. Make your first one in "Make a video".', credits_pill: '{n} credits',
      k_product: 'Product picture', pic_product: 'Product picture',
      k_product_hint: 'Choose one of your product pictures and a motion. The product stays exactly as it is.',
      need_product: 'Choose one of your product pictures.',
      refs_tip: 'Tip: name the pictures by their order, for example "the bottle from image 1".',
      model: 'Model', mn_fast: 'Fast', mn_cinema: 'Cinematic', mn_best: 'Best quality', mdesc_fast: 'Quick, and the best from a description. Up to 1080p.', mdesc_cinema: 'Smooth, realistic camera motion.', mdesc_best: 'The richest detail and the most natural motion.', refs_wan_only: '"Your pictures" works with Wan 3.0 only for now.', sound_always: 'Sound is always included with this model.', beta_tag: 'Admin test',
      mn_value: 'Best value', mdesc_value: 'Near-top quality at a low price, up to 2K.', lv_test: 'Test', lv_standard: 'Standard', lv_premium: 'Premium', from_per_sec: 'from {n} credits a second', up_to: 'up to {r}',
      ks_product: 'Animate a product photo', ks_text: 'From your words only', ks_refs: 'Keeps what is in them', ks_frames: 'From one picture to another',
      camera: 'Camera', settings: 'Settings', per_sec: '{n} credits a second', no_music: 'No music',
      c_auto: 'Auto', c_push: 'Push in', c_orbit: 'Orbit', c_pan: 'Pan', c_pull: 'Pull back', c_crane: 'Rise up', c_handheld: 'Handheld', c_static: 'Still',
      cd_auto: 'Your description decides how the camera moves.', cd_push: 'Moves slowly closer to the subject.', cd_orbit: 'Circles around the subject.',
      cd_pan: 'Glides across the scene from left to right.', cd_pull: 'Starts on the details, then moves back to show everything.',
      cd_crane: 'Rises up and ends looking down on the scene.', cd_handheld: 'Small natural shakes, like a phone video on social media.', cd_static: 'The camera does not move; only the scene does.',
      director: 'Director controls', director_sub: 'Speed, look, light, music and what to avoid', changed_n: '{n} changed', reset: 'Reset to default',
      speed: 'Camera speed', sp_gentle: 'Gentle', sp_normal: 'Normal', sp_dynamic: 'Dynamic',
      look: 'Look', lk_auto: 'Auto', lk_bright: 'Bright', lk_luxury: 'Luxury', lk_cinematic: 'Cinematic', lk_soft: 'Soft pastel', lk_night: 'Neon night',
      light: 'Light', lt_auto: 'Auto', lt_daylight: 'Daylight', lt_golden: 'Golden hour', lt_studio: 'Studio', lt_dramatic: 'Dramatic',
      music_style: 'Music style', mu_calm: 'Calm', mu_upbeat: 'Upbeat', mu_luxury: 'Elegant', mu_energetic: 'Energetic',
      details: 'Extra details (optional)', ph_details: 'Example: water drops on the bottle, a few rose petals falling',
      avoid: 'Avoid (optional)', ph_avoid: 'Example: people, text, fast cuts', improve: 'Improve', improving: 'Improving…',
      share: 'Share',
      try_idea: 'Start from an idea', surprise: 'Surprise me', recent: 'Recent',
      set_title: 'Video settings', set_done: 'Done', cr: '{n} cr',
      style: 'Style', st_auto: 'Auto', st_luxury: 'Luxury ad', st_cozy: 'Cozy', st_cinema: 'Cinematic', st_energy: 'Energetic', st_neon: 'Neon',
      sd_auto: 'The AI decides the camera, light and look.', sd_luxury: 'Slow, elegant, dramatic light.', sd_cozy: 'Warm, soft and gentle.',
      sd_cinema: 'Film look, camera rising over the scene.', sd_energy: 'Bright, fast and lively.', sd_neon: 'Night colours and glowing light.', sd_custom: 'Your own mix of camera, look and light.',
      draft_back: 'Draft restored', draft_lost: 'Add your uploaded photo again.', start_over: 'Start over', same_last: 'Same as my last video',
      add_pic: 'Add a picture', add_sub: 'Camera · Phone · My pictures', take_photo: 'Take a photo', from_device: 'From my phone',
      ready: 'Your video is ready', fail_n: 'A video could not be made. Your credits were given back.', ready_body: 'Open "My videos" to watch it.',
    },
    fr: {
      btn: 'Vidéo', title: 'Créer une vidéo', motion: 'Mouvement', level: 'Qualité', length: 'Durée', shape: 'Format',
      sound: 'Musique de fond', note: 'Instruction en plus (admin)',
      m_orbit: 'Tour du produit', m_push: 'Rapprochement', m_light: 'Balayage de lumière', m_reveal: 'Révélation', m_spin: 'Plateau tournant', m_float: 'Lévitation',
      d_orbit: 'La caméra tourne autour du produit.', d_push: 'La caméra avance du plan large au gros plan.', d_light: 'Une bande de lumière glisse sur le produit.', d_reveal: 'Commence sur les détails, puis recule pour tout montrer.', d_spin: 'Le produit tourne à 360° sur un plateau.', d_float: 'Le produit flotte et tourne dans les airs.',
      l_test: 'Test 480p', l_standard: 'Standard 720p', l_premium: 'Premium 1080p',
      s_916: 'TikTok / Reels', s_11: 'Carré', s_169: 'Large', s_34: 'Portrait',
      price: '{c} crédits', approx: '≈ {a}–{b} DA', have: 'Vous avez {n} → il restera {m}', short: 'Il vous manque {n} crédits.',
      admin_free: 'Gratuit pour les admins · coût ≈ ${usd}',
      make: 'Créer la vidéo', buy: 'Acheter des crédits', cancel: 'Annuler', confirm_title: 'Créer cette vidéo ?',
      confirm_yes: 'Oui, créer', confirm_used: '{c} crédits seront utilisés (il vous en restera {m}).',
      confirm_wait: 'Cela prend quelques minutes. Vous pouvez quitter la page ; nous vous prévenons ici dès que c\'est prêt. En cas d\'échec, vos crédits sont rendus.',
      changed: 'Le prix a changé. Vérifiez-le et confirmez à nouveau.',
      mine: 'Mes vidéos', making: 'Création de votre vidéo…', making_hint: 'En général 2 à 10 minutes. Vous pouvez quitter la page.',
      failed: 'Cette vidéo n\'a pas pu être créée. Vos crédits ont été rendus.', download: 'Télécharger', del: 'Supprimer',
      del_q: 'Supprimer définitivement cette vidéo ?', started: 'Votre vidéo est en cours. Nous vous prévenons dès qu\'elle est prête.',
      paid_only: 'Les vidéos sont réservées aux clients ayant acheté un pack.', play: 'Jouez en attendant', secs: '{n} s',
      entry_title: 'Créer une vidéo', entry_sub: 'À partir d\'une description, de vos images, ou d\'une première et dernière image.',
      start: 'Partir de', k_text: 'Description', k_refs: 'Vos images', k_frames: 'Première & dernière image',
      k_text_hint: 'Décrivez la scène : la vidéo est créée à partir de vos mots.',
      k_refs_hint: 'Ajoutez 1 à 4 images (un produit, une personne, un lieu). La vidéo garde ce qu\'elles montrent ; dites ce qui se passe ci-dessous.',
      k_frames_hint: 'La vidéo commence exactement sur la première image et finit sur la dernière (la dernière est facultative).',
      prompt: 'Décrivez la vidéo', prompt_opt: 'Décrivez la vidéo (facultatif)',
      ph_text: 'Exemple : un verre de jus d\'orange frais sur une table de cuisine ensoleillée, mouvement de caméra lent',
      ph_refs: 'Exemple : le parfum de l\'image 1 sur des pierres noires mouillées, pluie fine, lumière dorée',
      ph_frames: 'Exemple : la caméra passe lentement de la première scène à la seconde',
      upload: 'Importer', from_mine: 'Mes images', first: 'Première image', last: 'Dernière image (facultatif)', remove: 'Retirer',
      pic_n: 'Image {n}', pick_title: 'Choisissez une de vos images', pick_empty: 'Pas encore d\'images.', back: 'Retour',
      shape_auto: 'La vidéo garde le format de l\'image.', auto: 'auto',
      need_prompt: 'Décrivez la vidéo en quelques mots.', need_pic: 'Ajoutez au moins une image.', need_first: 'Ajoutez la première image.',
      reading: 'Préparation de l\'image…',
      sw_images: 'Images', sw_video: 'Vidéo', studio_title: 'Studio vidéo', tab_make: 'Créer une vidéo', tab_mine: 'Mes vidéos', image_studio: 'Studio images',
      no_videos: 'Pas encore de vidéos. Créez la première dans « Créer une vidéo ».', credits_pill: '{n} crédits',
      k_product: 'Image produit', pic_product: 'Image produit',
      k_product_hint: 'Choisissez une de vos images produit et un mouvement. Le produit reste exactement tel quel.',
      need_product: 'Choisissez une de vos images produit.',
      refs_tip: 'Astuce : nommez les images par leur ordre, par exemple « le flacon de l\'image 1 ».',
      model: 'Modèle', mn_fast: 'Rapide', mn_cinema: 'Cinéma', mn_best: 'Meilleure qualité', mdesc_fast: 'Rapide, et le meilleur à partir d\'une description. Jusqu\'à 1080p.', mdesc_cinema: 'Mouvements de caméra fluides et réalistes.', mdesc_best: 'Le plus de détails et le mouvement le plus naturel.', refs_wan_only: '« Vos images » fonctionne pour l\'instant avec Wan 3.0 seulement.', sound_always: 'Le son est toujours inclus avec ce modèle.', beta_tag: 'Test admin',
      mn_value: 'Meilleur prix', mdesc_value: 'Qualité presque au sommet pour un petit prix, jusqu\'à 2K.', lv_test: 'Test', lv_standard: 'Standard', lv_premium: 'Premium', from_per_sec: 'dès {n} crédits la seconde', up_to: 'jusqu\'à {r}',
      ks_product: 'Animer une photo produit', ks_text: 'Seulement avec vos mots', ks_refs: 'Garde ce qu\'elles montrent', ks_frames: 'D\'une image à l\'autre',
      camera: 'Caméra', settings: 'Réglages', per_sec: '{n} crédits la seconde', no_music: 'Sans musique',
      c_auto: 'Auto', c_push: 'Avancer', c_orbit: 'Tourner autour', c_pan: 'Panoramique', c_pull: 'Reculer', c_crane: 'Monter', c_handheld: 'À la main', c_static: 'Fixe',
      cd_auto: 'Votre description décide du mouvement de la caméra.', cd_push: 'S\'approche lentement du sujet.', cd_orbit: 'Tourne autour du sujet.',
      cd_pan: 'Glisse sur la scène de gauche à droite.', cd_pull: 'Commence sur les détails, puis recule pour tout montrer.',
      cd_crane: 'Monte et finit en regardant la scène d\'en haut.', cd_handheld: 'Légers mouvements naturels, comme une vidéo au téléphone.', cd_static: 'La caméra ne bouge pas ; seule la scène bouge.',
      director: 'Réglages du réalisateur', director_sub: 'Vitesse, ambiance, lumière, musique et ce qu\'il faut éviter', changed_n: '{n} modifiés', reset: 'Revenir aux réglages de base',
      speed: 'Vitesse de la caméra', sp_gentle: 'Douce', sp_normal: 'Normale', sp_dynamic: 'Dynamique',
      look: 'Ambiance', lk_auto: 'Auto', lk_bright: 'Lumineuse', lk_luxury: 'Luxe', lk_cinematic: 'Cinéma', lk_soft: 'Pastel', lk_night: 'Néon de nuit',
      light: 'Lumière', lt_auto: 'Auto', lt_daylight: 'Jour', lt_golden: 'Heure dorée', lt_studio: 'Studio', lt_dramatic: 'Dramatique',
      music_style: 'Style de musique', mu_calm: 'Calme', mu_upbeat: 'Entraînante', mu_luxury: 'Élégante', mu_energetic: 'Énergique',
      details: 'Détails en plus (facultatif)', ph_details: 'Exemple : gouttes d\'eau sur le flacon, quelques pétales de rose qui tombent',
      avoid: 'À éviter (facultatif)', ph_avoid: 'Exemple : personnes, texte, coupes rapides', improve: 'Améliorer', improving: 'Amélioration…',
      share: 'Partager',
      try_idea: 'Partir d\'une idée', surprise: 'Surprenez-moi', recent: 'Récents',
      set_title: 'Réglages de la vidéo', set_done: 'Terminé', cr: '{n} cr',
      style: 'Style', st_auto: 'Auto', st_luxury: 'Pub luxe', st_cozy: 'Cosy', st_cinema: 'Cinéma', st_energy: 'Énergique', st_neon: 'Néon',
      sd_auto: 'L\'IA choisit la caméra, la lumière et le rendu.', sd_luxury: 'Mouvement lent, élégant, lumière dramatique.', sd_cozy: 'Chaud, doux et paisible.',
      sd_cinema: 'Rendu film, caméra qui s\'élève au-dessus de la scène.', sd_energy: 'Lumineux, rapide et vivant.', sd_neon: 'Couleurs de nuit et lumière éclatante.', sd_custom: 'Votre propre mélange de caméra, rendu et lumière.',
      draft_back: 'Brouillon restauré', draft_lost: 'Ajoutez à nouveau votre photo importée.', start_over: 'Recommencer', same_last: 'Comme ma dernière vidéo',
      add_pic: 'Ajouter une image', add_sub: 'Photo · Téléphone · Mes images', take_photo: 'Prendre une photo', from_device: 'Depuis mon téléphone',
      ready: 'Votre vidéo est prête', fail_n: 'Une vidéo n\'a pas pu être créée. Vos crédits ont été rendus.', ready_body: 'Ouvrez « Mes vidéos » pour la voir.',
    },
    ar: {
      btn: 'فيديو', title: 'إنشاء فيديو', motion: 'الحركة', level: 'الجودة', length: 'المدة', shape: 'الشكل',
      sound: 'موسيقى خلفية', note: 'تعليمات إضافية (للمشرف فقط)',
      m_orbit: 'دوران حول المنتج', m_push: 'اقتراب', m_light: 'مرور الضوء', m_reveal: 'كشف تدريجي', m_spin: 'قاعدة دوّارة', m_float: 'طفو في الهواء',
      d_orbit: 'تدور الكاميرا حول المنتج.', d_push: 'تقترب الكاميرا من لقطة واسعة إلى لقطة قريبة.', d_light: 'يمرّ شريط من الضوء على المنتج.', d_reveal: 'تبدأ بالتفاصيل ثم تبتعد لتُظهر المنتج كاملًا.', d_spin: 'يدور المنتج 360° على قاعدة دوّارة.', d_float: 'يطفو المنتج ويدور في الهواء.',
      l_test: 'تجربة 480p', l_standard: 'عادي 720p', l_premium: 'ممتاز 1080p',
      s_916: 'تيك توك / ريلز', s_11: 'مربع', s_169: 'عريض', s_34: 'طولي',
      price: '{c} رصيد', approx: '≈ {a}–{b} دج', have: 'لديك {n} ← يتبقى {m}', short: 'تحتاج {n} رصيد إضافي.',
      admin_free: 'مجاني للمشرف · التكلفة ≈ \u2066${usd}\u2069',
      make: 'إنشاء الفيديو', buy: 'شراء رصيد', cancel: 'إلغاء', confirm_title: 'إنشاء هذا الفيديو؟',
      confirm_yes: 'نعم، أنشئه', confirm_used: 'سيُستخدم {c} رصيد (يتبقى لك {m}).',
      confirm_wait: 'يستغرق بضع دقائق. يمكنك مغادرة الصفحة؛ سنُعلمك هنا عندما يكون جاهزًا. إذا فشل، يُعاد رصيدك.',
      changed: 'تغيّر السعر. تحقق منه وأكّد مرة أخرى.',
      mine: 'فيديوهاتي', making: 'جارٍ إنشاء الفيديو…', making_hint: 'عادة من 2 إلى 10 دقائق. يمكنك مغادرة الصفحة.',
      failed: 'تعذّر إنشاء هذا الفيديو. أُعيد إليك رصيدك.', download: 'تحميل', del: 'حذف',
      del_q: 'حذف هذا الفيديو نهائيًا؟', started: 'جارٍ تجهيز الفيديو. سنُعلمك عندما يكون جاهزًا.',
      paid_only: 'الفيديوهات متاحة للزبائن الذين اشتروا باقة.', play: 'العب أثناء الانتظار', secs: '{n} ث',
      entry_title: 'إنشاء فيديو', entry_sub: 'من وصف، أو من صورك، أو من صورة أولى وأخيرة.',
      start: 'ابدأ من', k_text: 'وصف', k_refs: 'صورك', k_frames: 'صورة أولى وأخيرة',
      k_text_hint: 'صف المشهد: يُصنع الفيديو من كلماتك.',
      k_refs_hint: 'أضف من 1 إلى 4 صور (منتج، شخص، مكان). يحافظ الفيديو على ما فيها؛ اكتب ما يحدث في الأسفل.',
      k_frames_hint: 'يبدأ الفيديو بالصورة الأولى تمامًا وينتهي بالأخيرة (الأخيرة اختيارية).',
      prompt: 'صف الفيديو', prompt_opt: 'صف الفيديو (اختياري)',
      ph_text: 'مثال: كأس عصير برتقال طازج على طاولة مطبخ مشمسة، حركة كاميرا بطيئة، ضوء الصباح',
      ph_refs: 'مثال: العطر من الصورة 1 على حجارة سوداء مبللة، مطر خفيف، ضوء ذهبي ناعم',
      ph_frames: 'مثال: تنتقل الكاميرا ببطء من المشهد الأول إلى الثاني',
      upload: 'رفع صورة', from_mine: 'من صوري', first: 'الصورة الأولى', last: 'الصورة الأخيرة (اختياري)', remove: 'إزالة',
      pic_n: 'صورة {n}', pick_title: 'اختر إحدى صورك', pick_empty: 'لا توجد صور بعد.', back: 'رجوع',
      shape_auto: 'يحافظ الفيديو على شكل الصورة.', auto: 'تلقائي',
      need_prompt: 'صف الفيديو ببضع كلمات.', need_pic: 'أضف صورة واحدة على الأقل.', need_first: 'أضف الصورة الأولى.',
      reading: 'جارٍ تجهيز الصورة…',
      sw_images: 'الصور', sw_video: 'الفيديو', studio_title: 'استوديو الفيديو', tab_make: 'إنشاء فيديو', tab_mine: 'فيديوهاتي', image_studio: 'استوديو الصور',
      no_videos: 'لا توجد فيديوهات بعد. أنشئ أول فيديو من «إنشاء فيديو».', credits_pill: '{n} رصيد',
      k_product: 'صورة منتج', pic_product: 'صورة المنتج',
      k_product_hint: 'اختر إحدى صور منتجاتك وحركة. يبقى المنتج كما هو تمامًا.',
      need_product: 'اختر إحدى صور منتجاتك.',
      refs_tip: 'نصيحة: سمِّ الصور حسب ترتيبها، مثلًا «القارورة من الصورة 1».',
      model: 'النموذج', mn_fast: 'سريع', mn_cinema: 'سينمائي', mn_best: 'أفضل جودة', mdesc_fast: 'سريع، والأفضل انطلاقًا من وصف. حتى 1080p.', mdesc_cinema: 'حركة كاميرا سلسة وواقعية.', mdesc_best: 'أدق التفاصيل وأكثر حركة طبيعية.', refs_wan_only: '«صورك» تعمل حاليًا مع Wan 3.0 فقط.', sound_always: 'الصوت مضمَّن دائمًا مع هذا النموذج.', beta_tag: 'تجربة المشرف',
      mn_value: 'أفضل قيمة', mdesc_value: 'جودة قريبة من القمة بسعر منخفض، حتى 2K.', lv_test: 'تجربة', lv_standard: 'عادي', lv_premium: 'ممتاز', from_per_sec: 'ابتداءً من {n} رصيد للثانية', up_to: 'حتى {r}',
      ks_product: 'حرّك صورة منتج', ks_text: 'من كلماتك فقط', ks_refs: 'يحافظ على ما فيها', ks_frames: 'من صورة إلى أخرى',
      camera: 'الكاميرا', settings: 'الإعدادات', per_sec: '{n} رصيد للثانية', no_music: 'بدون موسيقى',
      c_auto: 'تلقائي', c_push: 'اقتراب', c_orbit: 'دوران', c_pan: 'تحريك أفقي', c_pull: 'ابتعاد', c_crane: 'صعود', c_handheld: 'باليد', c_static: 'ثابتة',
      cd_auto: 'وصفك يحدّد حركة الكاميرا.', cd_push: 'تقترب ببطء من الموضوع.', cd_orbit: 'تدور حول الموضوع.',
      cd_pan: 'تنساب عبر المشهد من اليسار إلى اليمين.', cd_pull: 'تبدأ بالتفاصيل ثم تبتعد لتُظهر كل شيء.',
      cd_crane: 'ترتفع وتنتهي بنظرة على المشهد من الأعلى.', cd_handheld: 'اهتزازات خفيفة طبيعية، مثل فيديو هاتف على مواقع التواصل.', cd_static: 'الكاميرا لا تتحرك؛ المشهد وحده يتحرك.',
      director: 'تحكم المخرج', director_sub: 'السرعة، الطابع، الإضاءة، الموسيقى وما يجب تجنّبه', changed_n: '{n} معدّلة', reset: 'العودة إلى الإعدادات الأصلية',
      speed: 'سرعة الكاميرا', sp_gentle: 'هادئة', sp_normal: 'عادية', sp_dynamic: 'سريعة',
      look: 'الطابع', lk_auto: 'تلقائي', lk_bright: 'مشرق', lk_luxury: 'فاخر', lk_cinematic: 'سينمائي', lk_soft: 'ألوان ناعمة', lk_night: 'نيون ليلي',
      light: 'الإضاءة', lt_auto: 'تلقائي', lt_daylight: 'ضوء النهار', lt_golden: 'الساعة الذهبية', lt_studio: 'استوديو', lt_dramatic: 'درامية',
      music_style: 'نوع الموسيقى', mu_calm: 'هادئة', mu_upbeat: 'مرحة', mu_luxury: 'أنيقة', mu_energetic: 'حماسية',
      details: 'تفاصيل إضافية (اختياري)', ph_details: 'مثال: قطرات ماء على القارورة، بتلات ورد تتساقط',
      avoid: 'تجنّب (اختياري)', ph_avoid: 'مثال: أشخاص، نصوص، لقطات سريعة', improve: 'تحسين', improving: 'جارٍ التحسين…',
      share: 'مشاركة',
      try_idea: 'ابدأ من فكرة', surprise: 'فاجئني', recent: 'الأخيرة',
      set_title: 'إعدادات الفيديو', set_done: 'تم', cr: '{n} رصيد',
      style: 'الأسلوب', st_auto: 'تلقائي', st_luxury: 'إعلان فاخر', st_cozy: 'دافئ', st_cinema: 'سينمائي', st_energy: 'حيوي', st_neon: 'نيون ليلي',
      sd_auto: 'يقرّر الذكاء الاصطناعي الكاميرا والضوء والمظهر.', sd_luxury: 'حركة بطيئة وأنيقة وإضاءة درامية.', sd_cozy: 'أجواء دافئة وناعمة وهادئة.',
      sd_cinema: 'مظهر سينمائي وكاميرا ترتفع فوق المشهد.', sd_energy: 'ألوان ساطعة وحركة سريعة نابضة.', sd_neon: 'ألوان الليل وإضاءة متوهجة.', sd_custom: 'مزيجك الخاص من الكاميرا والمظهر والضوء.',
      draft_back: 'تمت استعادة مسودتك', draft_lost: 'أضف صورتك المرفوعة من جديد.', start_over: 'ابدأ من جديد', same_last: 'مثل فيديوي الأخير',
      add_pic: 'أضف صورة', add_sub: 'الكاميرا · الهاتف · صوري', take_photo: 'التقط صورة', from_device: 'من هاتفي',
      ready: 'فيديوك جاهز', fail_n: 'تعذّر إنجاز فيديو. أُعيد رصيدك.', ready_body: 'افتح «فيديوهاتي» لمشاهدته.',
    },
  };
  const lang = () => { const l = (document.documentElement.lang || 'en').slice(0, 2); return TEXT[l] ? l : 'en'; };
  const T = (k, vars) => {
    let s = TEXT[lang()][k] || TEXT.en[k] || k;
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(String(b));
    return s;
  };
  const ASPECT_LABEL = { '9:16': 's_916', '1:1': 's_11', '16:9': 's_169', '3:4': 's_34' };
  // Line icons (fixed markup, never user text). Motion and start-kind names map onto these.
  const SVG = {
    product: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
    text: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    refs: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8.5 8"/>',
    frames: '<rect x="2.5" y="6" width="7" height="12" rx="1.5"/><rect x="14.5" y="6" width="7" height="12" rx="1.5"/><path d="M10.8 12h2.4"/>',
    orbit: '<ellipse cx="12" cy="12" rx="9.5" ry="4"/><circle cx="12" cy="12" r="2.2"/>',
    push: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',
    light: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    reveal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
    spin: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/>',
    float: '<path d="M12 3l1.9 4.7 4.6 1.8-4.6 1.9L12 16l-1.9-4.6-4.6-1.9 4.6-1.8z"/><path d="M6 18l.7 1.6 1.6.7-1.6.6L6 22.5l-.7-1.6-1.6-.6 1.6-.7z"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8.5 8"/>',
    video: '<rect x="2.5" y="6" width="13.5" height="12" rx="2.5"/><path d="M16 10.2l5.5-3.2v10l-5.5-3.2z"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.8v6.4l5.2-3.2z"/>',
    back: '<path d="M14.5 6l-6 6 6 6"/>',
    wand: '<path d="M4 20L15 9"/><path d="M14 4v3M12.5 5.5h3M19 9v3M17.5 10.5h3M18 3.5l1 1"/><path d="M13.5 8.5l2 2"/>',
    pan: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
    crane: '<path d="M12 20V5M7 10l5-5 5 5"/><path d="M5 20h14"/>',
    hand: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.9-2.7 7-6.5 7-2.3 0-3.9-1.2-5.1-3L4 15.4a1.5 1.5 0 0 1 2.5-1.6L8 15.5"/>',
    tripod: '<rect x="8" y="3" width="8" height="6" rx="1.5"/><path d="M12 9v3M12 12l-6 9M12 12l6 9M12 12v9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    chev: '<path d="M9.5 6l6 6-6 6"/>',
  };
  function ico(name, size) {
    const n = document.createElement('span');
    n.className = 'vd-ico';
    n.setAttribute('aria-hidden', 'true');
    if (SVG[name]) n.innerHTML = `<svg viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${SVG[name]}</svg>`;
    return n;
  }
  const ICON = { orbit: 'orbit', push: 'push', light: 'light', reveal: 'reveal', spin: 'spin', float: 'float' };

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.forEach((c) => c != null && n.append(c));
    return n;
  }

  let opts = null;          // from /api/videos/options
  let access = null;        // 'yes' | 'buy'
  let hooks = {};           // { getCredits, setCredits, list (element) }
  let videos = [];
  let pollTimer = null;
  let choice = null;
  let creator = null;       // { kind, prompt, slots: [{ file, gen, url }] }
  let myPictures = null;    // the user's pictures, for "My pictures" in the creator

  function load(key, fallback) { try { return JSON.parse(localStorage.getItem('lamsa_video_' + key)) || fallback; } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem('lamsa_video_' + key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // ---------- Price ----------
  // Video models: simple name + the model's own name as a tag (the server says which ones this account sees).
  const MODEL_INFO = {
    'wan-3.0': { name: 'mn_fast', desc: 'mdesc_fast', tag: 'Wan 3.0' },
    'minimax-h3-video': { name: 'mn_value', desc: 'mdesc_value', tag: 'MiniMax H3' },
    'kling-4.0': { name: 'mn_cinema', desc: 'mdesc_cinema', tag: 'Kling 4.0' },
    'seedance-2.5': { name: 'mn_best', desc: 'mdesc_best', tag: 'Seedance 2.5' },
  };
  const modelInfo = (id) => MODEL_INFO[id] || (String(id).startsWith('animate-') ? { name: '', desc: '', tag: 'Animate' } : { name: '', desc: '', tag: id });
  function curModel() {
    const list = opts.models && opts.models.length ? opts.models : [{ id: opts.default_model || 'wan-3.0', levels: opts.levels, seconds: opts.seconds, refs: true, sound: 'toggle' }];
    return list.find((m) => m.id === choice.model) || list[0];
  }
  const resLabel = (r) => (String(r).toLowerCase() === '2k' ? '2K' : r);
  const levelLabel = (l) => `${T('lv_' + l.id)} ${resLabel(l.resolution)}`;
  const curLevel = () => { const m = curModel(); return m.levels.find((l) => l.id === choice.level) || m.levels[0]; };
  function quote() { return Math.ceil(curLevel().credits_per_second * choice.seconds); }
  const usd = () => ((curLevel().usd_per_second || 0) * choice.seconds).toFixed(2);
  const round10 = (n) => Math.round(n / 10) * 10;

  // ---------- Panel ----------
  function chips(name, items, value, onPick) {
    const row = el('div', { class: 'vd-chips', role: 'radiogroup', 'aria-label': name });
    items.forEach(([v, label, icon]) => {
      row.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-chip', 'aria-checked': String(v === value), 'data-v': v,
        onclick: () => { row.querySelectorAll('.vd-chip').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v))); onPick(v); },
      }, icon ? ico(icon) : null, el('span', { text: label })));
    });
    return row;
  }

  const iso = (t) => `⁦${t}⁩`;   // keeps "720p" and "9:16" in one piece inside Arabic text
  function modelName(id) { const info = modelInfo(id); return info.name ? T(info.name) : info.tag; }
  const hasSound = () => choice.sound || curModel().sound === 'always';
  // "Fast · 720p · 5 s · 9:16": what the settings sheet holds, in one line.
  function settingsLine() {
    const parts = [];
    if ((opts.models || []).length > 1) parts.push(modelName(choice.model));
    parts.push(iso(resLabel(curLevel().resolution)), T('secs', { n: choice.seconds }));
    if (creator && (creator.kind === 'text' || creator.kind === 'refs')) parts.push(iso(choice.aspect));
    if (!hasSound()) parts.push(T('no_music'));
    return parts.join(' · ');
  }

  // Bottom bar: the price, and under it the settings in one line (or, when credits are short, what is missing).
  function priceBox() {
    const box = el('div', { class: 'vd-price', 'aria-live': 'polite' });
    const credits = hooks.getCredits();
    const c = quote();
    const top = el('div', { class: 'vd-price-top' }, el('strong', { text: T('price', { c }) }));
    top.append(el('span', { class: 'hint', text: opts.admin ? `≈ ${iso('$' + usd())}` : T('approx', { a: round10(c * opts.dzd_per_credit.low), b: round10(c * opts.dzd_per_credit.high) }) }));
    box.append(top);
    const ok = !!opts.admin || credits >= c;
    box.append(ok ? el('div', { class: 'vd-price-sub', text: settingsLine() }) : el('div', { class: 'vd-short', text: T('short', { n: c - credits }) }));
    box.classList.toggle('vd-price-short', !ok);
    return { box, ok };
  }

  // The form is drawn into the video studio page (hooks.form).
  const body = () => hooks.form;
  const topOfForm = () => { const b = body(); if (b && b.getBoundingClientRect().top < 60) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  // ---------- Studio form ----------
  // Simple on top (how to start, the pictures or words, the camera, quality/length/shape), deeper control in
  // the "Director" panel, and price + Make video in a bar that stays at the bottom of the screen.
  const CAMERA_ICON = { auto: 'wand', push: 'push', orbit: 'orbit', pan: 'pan', pull: 'reveal', crane: 'crane', handheld: 'hand', static: 'tripod' };
  const KIND_SUB = { product: 'ks_product', text: 'ks_text', refs: 'ks_refs', frames: 'ks_frames' };
  const DIRECTOR_DEFAULTS = { speed: 'normal', look: 'auto', light: 'auto', music: 'calm' };

  function section(title, ...kids) {
    return el('section', { class: 'vd-sec' }, title ? el('h3', { class: 'vd-h' }, el('span', { text: title })) : null, ...kids);
  }

  function kindCards() {
    const grid = el('div', { class: 'vd-kinds', role: 'radiogroup', 'aria-label': T('start') });
    KINDS.forEach(([k, icon]) => {
      grid.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-kind', 'aria-checked': String(creator.kind === k),
        onclick: () => {
          if (creator.kind === k) return;
          // A picture chosen in one way carries over to the next (except into "description", which has none).
          const keep = creator.slots.filter(Boolean).slice(0, 1);
          creator.kind = k;
          creator.slots = k === 'product' ? keep.filter((x) => x.gen && x.product !== false) : keep;
          if (k === 'refs' && !curModel().refs) {
            const withRefs = (opts.models || []).find((m) => m.refs);
            if (withRefs) { choice.model = withRefs.id; fitModel(); remember(); }
          }
          save('kind', k);
          saveDraft();
          renderForm();
        },
      }, el('span', { class: 'vd-kind-ico' }, ico(icon, 20)), el('strong', { text: T('k_' + k) }), el('small', { text: T(KIND_SUB[k]) })));
    });
    return grid;
  }

  // Camera moves (or product motions): a swipe row, each tile with a tiny looping preview and one line saying what it does.
  const PREVIEWS = ['auto', 'push', 'orbit', 'pan', 'pull', 'crane', 'handheld', 'static', 'light', 'reveal', 'spin', 'float'];
  function tiles(name, items, value, onPick, descOf) {
    const desc = el('p', { class: 'hint vd-tile-desc', 'aria-live': 'polite', text: descOf(value) });
    const grid = el('div', { class: 'vd-tiles vd-swipe', role: 'radiogroup', 'aria-label': name });
    items.forEach(([v, label, icon]) => {
      grid.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-tile', 'aria-checked': String(v === value), 'data-v': v,
        onclick: () => {
          grid.querySelectorAll('.vd-tile').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v)));
          desc.textContent = descOf(v);
          onPick(v);
        },
      }, PREVIEWS.includes(v) ? el('span', { class: 'vd-pv pv-' + v, 'aria-hidden': 'true' }) : el('span', { class: 'vd-tile-ico' }, ico(icon, 22)), el('span', { text: label })));
    });
    // Start with the chosen tile in the middle of the row.
    requestAnimationFrame(() => {
      const on = grid.querySelector('[aria-checked="true"]');
      if (!on || grid.scrollWidth <= grid.clientWidth) return;
      const g = grid.getBoundingClientRect(); const r = on.getBoundingClientRect();
      grid.scrollLeft += (r.left + r.width / 2) - (g.left + g.width / 2);
    });
    return [grid, desc];
  }

  function field(label, control) {
    return el('div', { class: 'vd-field' }, el('span', { class: 'vd-field-label', text: label }), control);
  }

  function lengths() {
    const { min, max } = curModel().seconds;
    const base = opts.admin ? [2, 5, 10, 15, 30] : [5, 8, 10, 15];
    return [...new Set(base.map((n) => Math.min(max, Math.max(min, n))))];
  }

  // After a model change: keep the level, length and kind valid for that model.
  function fitModel() {
    const m = curModel();
    choice.model = m.id;
    if (!m.levels.some((l) => l.id === choice.level)) choice.level = (m.levels.find((l) => l.id === 'standard') || m.levels[0]).id;
    if (!shapes().includes(choice.aspect)) choice.aspect = shapes()[0];
    const lens = lengths();
    if (!lens.includes(choice.seconds)) choice.seconds = lens.reduce((a, n) => (Math.abs(n - choice.seconds) < Math.abs(a - choice.seconds) ? n : a), lens[0]);
  }

  // The shapes the chosen model takes.
  function shapes() { const a = curModel().aspects; return a && a.length ? opts.aspects.filter((x) => a.includes(x)) : opts.aspects; }

  function modelCards(onPick) {
    const list = opts.models || [];
    const grid = el('div', { class: 'vd-models', role: 'radiogroup', 'aria-label': T('model') });
    list.forEach((m) => {
      const info = modelInfo(m.id);
      const off = creator.kind === 'refs' && !m.refs;
      const top = m.levels[m.levels.length - 1].resolution;
      const from = m.levels.filter((l) => l.id !== 'test').reduce((a, l) => Math.min(a, l.credits_per_second), Infinity);
      grid.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-model', 'aria-checked': String(choice.model === m.id), disabled: off,
        onclick: () => { if (choice.model === m.id) return; choice.model = m.id; fitModel(); remember(); onPick(); },
      },
      el('span', { class: 'vd-model-top' }, el('strong', { text: info.name ? T(info.name) : m.id }),
        m.beta ? el('span', { class: 'vd-model-beta', text: T('beta_tag') }) : null),
      el('span', { class: 'vd-model-tag', text: info.tag }),
      info.desc ? el('small', { class: 'vd-model-desc', text: T(info.desc) }) : null,
      el('span', { class: 'vd-model-price', text: `${T('from_per_sec', { n: Number.isFinite(from) ? from : m.levels[0].credits_per_second })} · ${T('up_to', { r: resLabel(top) })}` })));
    });
    return grid;
  }

  function directorChanged() {
    let n = 0;
    ['speed', 'look', 'light'].forEach((k) => { if (choice[k] !== DIRECTOR_DEFAULTS[k]) n++; });
    if (choice.sound && choice.music !== DIRECTOR_DEFAULTS.music) n++;
    if ((choice.avoid || '').trim()) n++;
    if ((choice.note || '').trim()) n++;
    return n;
  }

  // ---------- One-tap styles ----------
  // Each style sets camera (or product motion), speed, look, light and music together. Only values this account's
  // server offers are used. The Director panel stays for those who want to change one thing.
  const STYLES = [
    { id: 'auto', dot: '#C9CCC9', set: { speed: 'normal', look: 'auto', light: 'auto', music: 'calm' }, camera: 'auto', motion: null },
    { id: 'luxury', dot: '#B08D57', set: { speed: 'gentle', look: 'luxury', light: 'dramatic', music: 'luxury' }, camera: 'push', motion: 'reveal' },
    { id: 'cozy', dot: '#E8A87C', set: { speed: 'gentle', look: 'soft', light: 'golden', music: 'calm' }, camera: 'push', motion: 'float' },
    { id: 'cinema', dot: '#3B5B7A', set: { speed: 'normal', look: 'cinematic', light: 'golden', music: 'calm' }, camera: 'crane', motion: 'orbit' },
    { id: 'energy', dot: '#F2542D', set: { speed: 'dynamic', look: 'bright', light: 'daylight', music: 'energetic' }, camera: 'handheld', motion: 'spin' },
    { id: 'neon', dot: '#7C4DFF', set: { speed: 'normal', look: 'night', light: 'dramatic', music: 'energetic' }, camera: 'orbit', motion: 'orbit' },
  ];
  const offered = (list, v, keep) => ((list || []).includes(v) ? v : keep);
  function styleTargets(st) {
    const t = {
      speed: offered(opts.speeds, st.set.speed, choice.speed),
      look: offered(opts.looks, st.set.look, choice.look),
      light: offered(opts.lights, st.set.light, choice.light),
      music: offered(opts.music, st.set.music, choice.music),
    };
    if (creator.kind === 'product') { if (st.motion) t.motion = offered(opts.motions, st.motion, choice.motion); }
    else t.camera = offered(opts.cameras, st.camera, choice.camera);
    return t;
  }
  const styleOn = (st) => Object.entries(styleTargets(st)).every(([k, v]) => choice[k] === v);

  // ---------- Draft: what is typed and chosen is kept, so a closed tab does not lose it ----------
  const DRAFT_DAYS = 7;
  let draftTimer = 0;
  let draftNote = null;      // { lost } while a restored draft is on screen
  let drawLast = null;       // redraws "Same as my last video" (the list of videos arrives after the form)
  function saveDraft() {
    if (drawLast) drawLast();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      if (!creator || !choice) return;
      const slots = creator.slots.map((x) => (x && x.gen ? { gen: x.gen, url: x.url, product: x.product !== false } : null));
      const lost = creator.slots.filter((x) => x && x.file).length;   // uploaded files cannot be kept
      if (!(creator.prompt || '').trim() && !slots.some(Boolean) && !lost) { try { localStorage.removeItem('lamsa_video_draft'); } catch (e) { /* private mode */ } return; }
      const c = {};
      ['model', 'level', 'seconds', 'aspect', 'sound', 'speed', 'look', 'light', 'music', 'camera', 'motion', 'note', 'avoid'].forEach((k) => { c[k] = choice[k]; });
      save('draft', { t: Date.now(), kind: creator.kind, prompt: creator.prompt || '', slots, lost, choice: c });
    }, 350);
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    draftNote = null;
    try { localStorage.removeItem('lamsa_video_draft'); } catch (e) { /* private mode */ }
  }
  // Puts a saved draft back (only when the studio was opened plainly, not from a picture or "Make another").
  function restoreDraft(kinds) {
    const d = load('draft', null);
    if (!d || !d.t || Date.now() - d.t > DRAFT_DAYS * 864e5 || !kinds.includes(d.kind)) return;
    const c = d.choice || {};
    if ((opts.models || []).some((m) => m.id === c.model)) choice.model = c.model;
    if (c.level) choice.level = c.level;
    if (c.seconds) choice.seconds = c.seconds;
    if (opts.aspects.includes(c.aspect)) choice.aspect = c.aspect;
    if (typeof c.sound === 'boolean') choice.sound = c.sound;
    choice.speed = offered(opts.speeds, c.speed, choice.speed);
    choice.look = offered(opts.looks, c.look, choice.look);
    choice.light = offered(opts.lights, c.light, choice.light);
    choice.music = offered(opts.music, c.music, choice.music);
    choice.camera = offered(opts.cameras, c.camera, choice.camera);
    choice.motion = offered(opts.motions, c.motion, choice.motion);
    choice.note = String(c.note || '').slice(0, 300);
    choice.avoid = String(c.avoid || '').slice(0, 200);
    const slots = (d.slots || []).map((x) => (x && x.gen ? { gen: String(x.gen), url: String(x.url || ''), product: x.product !== false } : null));
    creator = { kind: d.kind, prompt: String(d.prompt || '').slice(0, 1500), slots };
    if (!creator.prompt.trim() && !slots.some(Boolean) && !d.lost) return;
    draftNote = { lost: d.lost || 0 };
  }
  function startOver() {
    clearDraft();
    creator = { kind: creator.kind, prompt: '', slots: [] };
    choice.note = ''; choice.avoid = '';
    renderForm();
  }

  // ---------- Settings sheet: model, quality, length, shape, sound (with what each option costs) ----------
  function opt(label, sub, on, onclick, disabled) {
    return el('button', { type: 'button', role: 'radio', class: 'vd-opt', 'aria-checked': String(on), disabled, onclick },
      el('strong', { text: label }), sub ? el('small', { text: sub }) : null);
  }
  const creditsFor = (perSec, secs) => Math.ceil(perSec * secs);

  function openSettings() {
    return UI.sheet((sheet, close) => {
      sheet.classList.add('vd-set');
      const draw = () => {
        const m = curModel();
        const lvl = curLevel();
        const changed = () => { remember(); draw(); };
        const kids = [el('span', { class: 'lx-grab', 'aria-hidden': 'true' }), el('h3', { class: 'vd-set-title', text: T('set_title') })];
        if ((opts.models || []).length > 1) {
          const info = modelInfo(choice.model);
          kids.push(el('div', { class: 'vd-set-sec' }, el('span', { class: 'vd-field-label', text: T('model') }), modelCards(changed),
            info.desc ? el('p', { class: 'hint vd-model-now', text: T(info.desc) }) : null,
            creator.kind === 'refs' && (opts.models || []).some((x) => !x.refs) ? el('p', { class: 'hint vd-tile-desc', text: T('refs_wan_only') }) : null));
        }
        const group = (label, ...items) => el('div', { class: 'vd-set-sec' }, el('span', { class: 'vd-field-label', text: label }), ...items);
        kids.push(group(T('level'), el('div', { class: 'vd-opts', role: 'radiogroup', 'aria-label': T('level') },
          ...m.levels.map((l) => opt(levelLabel(l), T('cr', { n: creditsFor(l.credits_per_second, choice.seconds) }), l.id === choice.level, () => { choice.level = l.id; changed(); })))));
        kids.push(group(T('length'), el('div', { class: 'vd-opts', role: 'radiogroup', 'aria-label': T('length') },
          ...lengths().map((n) => opt(T('secs', { n }), T('cr', { n: creditsFor(lvl.credits_per_second, n) }), n === choice.seconds, () => { choice.seconds = n; changed(); })))));
        kids.push(creator.kind === 'text' || creator.kind === 'refs'
          ? group(T('shape'), el('div', { class: 'vd-opts', role: 'radiogroup', 'aria-label': T('shape') },
            ...shapes().map((x) => opt(iso(x), T(ASPECT_LABEL[x] || x), x === choice.aspect, () => { choice.aspect = x; changed(); }))))
          : group(T('shape'), el('p', { class: 'hint vd-shape-auto', text: T('shape_auto') })));
        const always = m.sound === 'always';
        const sw = el('input', { type: 'checkbox', class: 'vd-switch', id: 'vdSound', role: 'switch' });
        sw.checked = always || choice.sound;
        sw.disabled = always;
        sw.addEventListener('change', () => { choice.sound = sw.checked; remember(); });
        kids.push(el('label', { class: 'vd-sound', for: 'vdSound' }, el('span', {}, el('span', { text: T('sound') }),
          always ? el('small', { class: 'hint vd-sound-note', text: T('sound_always') }) : null), sw));
        kids.push(el('div', { class: 'vd-set-foot' }, el('button', { type: 'button', class: 'btn btn-primary btn-block', text: T('set_done'), onclick: () => close(true) })));
        sheet.replaceChildren(...kids);
      };
      draw();
    }, T('set_title'));
  }

  function renderForm(message) {
    const b = body();
    if (!b || !opts) return;
    b.innerHTML = '';
    if (access === 'buy') {
      b.append(el('p', { class: 'vd-msg', text: T('paid_only') }), el('a', { class: 'btn btn-primary btn-block', href: 'buy.html', text: T('buy') }));
      return;
    }
    if (message) b.append(el('div', { class: 'alert vd-alert', role: 'alert', text: message }));
    if (draftNote) {
      b.append(el('div', { class: 'vd-draft' }, el('span', { text: T('draft_back') + (draftNote.lost ? ' · ' + T('draft_lost') : '') }),
        el('button', { type: 'button', text: T('start_over'), onclick: startOver })));
    }
    // "Same as my last video": one tap to start from the last video's picture/words and settings
    const lastSlot = el('div', { class: 'vd-last-slot' });
    drawLast = () => {
      lastSlot.replaceChildren();
      const v = !(creator.prompt || '').trim() && !creator.slots.some(Boolean) && !draftNote ? videos.find(remixable) : null;
      if (v) lastSlot.append(el('button', { type: 'button', class: 'vd-last', onclick: () => again(v) }, ico('spin', 18),
        el('span', {}, el('strong', { text: T('same_last') }), el('small', { dir: 'auto', text: videoTitle(v) }))));
    };
    drawLast();
    b.append(lastSlot);

    // 1. How to start + what it starts from
    b.append(section(T('start'), kindCards(), el('p', { class: 'hint vd-kind-hint', text: T('k_' + creator.kind + '_hint') })));
    const input = el('div', { class: 'vd-input' });
    if (creator.kind !== 'text') {
      const grid = el('div', { class: 'vd-slots vd-slots-' + creator.kind });
      const n = slotCount();
      // Reference pictures fill in order: show the filled ones plus one empty slot.
      const shown = creator.kind === 'refs' ? Math.min(n, creator.slots.filter(Boolean).length + 1) : n;
      for (let i = 0; i < shown; i++) grid.append(slotView(i));
      input.append(grid);
    }
    if (creator.kind !== 'product') {
      const label = creator.kind === 'frames' ? T('prompt_opt') : T('prompt');
      const ta = el('textarea', { class: 'input vd-prompt', id: 'vdPrompt', rows: 3, maxlength: 1500, placeholder: T('ph_' + creator.kind), dir: 'auto' });
      ta.value = creator.prompt || '';
      ta.addEventListener('input', () => { creator.prompt = ta.value; saveDraft(); });
      const imp = el('button', { type: 'button', class: 'improve-in vd-improve' }, ico('float', 15), el('span', { text: T('improve') }));
      imp.addEventListener('click', async () => {
        const text = (creator.prompt || '').trim();
        if (text.length < 2) { ta.focus(); return; }
        imp.disabled = true; imp.lastChild.textContent = T('improving');
        try {
          const r = await api('/api/improve-prompt', { method: 'POST', body: { prompt: text, mode: 'video' } });
          creator.prompt = r.prompt; ta.value = r.prompt; saveDraft();
        } catch (err) { renderForm(err.message); return; }
        imp.disabled = false; imp.lastChild.textContent = T('improve');
      });
      input.append(el('label', { class: 'vd-field-label', for: 'vdPrompt', text: label }), el('div', { class: 'vd-prompt-box' }, ta, imp));
      // Starters: a few ready ideas (and "Surprise me"), then the last things this customer wrote.
      const fill = (text) => { creator.prompt = text; ta.value = text; ta.focus(); saveDraft(); };
      const L = lang();
      const ideaItems = IDEAS.map((x) => ({ label: x.name[L] || x.name.en, title: x.prompt[L] || x.prompt.en, onclick: () => fill(x.prompt[L] || x.prompt.en) }));
      ideaItems.unshift({ icon: 'shuffle', label: T('surprise'), onclick: () => {
        const pool = IDEAS.filter((x) => (x.prompt[L] || x.prompt.en) !== creator.prompt);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        fill(pick.prompt[L] || pick.prompt.en);
      } });
      input.append(el('div', { class: 'vd-starters' }, el('span', { class: 'vd-field-label', text: T('try_idea') }), UI.pills(ideaItems, 'vd-pills')));
      const recents = recentPrompts().list().slice(0, 4);
      if (recents.length) input.append(el('div', { class: 'vd-starters' }, el('span', { class: 'vd-field-label', text: T('recent') }),
        UI.pills(recents.map((text) => ({ label: text, title: text, onclick: () => fill(text) })), 'vd-pills')));
      if (creator.kind === 'refs') input.append(el('p', { class: 'hint vd-tip', text: T('refs_tip') }));
    }
    b.append(input);

    // 2. Style: one tap sets camera, speed, look, light and music together
    const stylePills = el('div', { class: 'vd-styles', role: 'radiogroup', 'aria-label': T('style') });
    const styleDesc = el('p', { class: 'hint vd-tile-desc', 'aria-live': 'polite' });
    STYLES.forEach((st) => {
      const dot = el('i', { class: 'vd-dot', 'aria-hidden': 'true' });
      dot.style.background = st.dot;
      stylePills.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-style', 'aria-checked': 'false', 'data-v': st.id,
        onclick: () => { Object.assign(choice, styleTargets(st)); remember(); renderForm(); },
      }, dot, el('span', { text: T('st_' + st.id) })));
    });
    function syncStyles() {
      const cur = STYLES.find(styleOn);
      stylePills.querySelectorAll('.vd-style').forEach((x) => x.setAttribute('aria-checked', String(!!cur && x.dataset.v === cur.id)));
      styleDesc.textContent = T('sd_' + (cur ? cur.id : 'custom'));
    }
    syncStyles();
    b.append(section(T('style'), stylePills, styleDesc));

    // 3. Camera / motion (swipe row with moving previews)
    const camera = creator.kind === 'product'
      ? tiles(T('motion'), opts.motions.map((m) => [m, T('m_' + m), ICON[m]]), choice.motion, (v) => { choice.motion = v; remember(); syncStyles(); }, (v) => T('d_' + v))
      : tiles(T('camera'), (opts.cameras || ['auto']).map((c) => [c, T('c_' + c), CAMERA_ICON[c] || 'video']), choice.camera, (v) => { choice.camera = v; remember(); syncStyles(); }, (v) => T('cd_' + v));
    b.append(section(creator.kind === 'product' ? T('motion') : T('camera'), ...camera));

    // 4. Settings: one row (Fast · 720p · 5 s · 9:16) that opens the sheet
    const rowSum = el('span', { class: 'vd-setrow-sum' });
    const row = el('button', { type: 'button', class: 'vd-setrow', 'aria-haspopup': 'dialog', onclick: async () => { await openSettings(); syncAll(); } },
      el('span', { class: 'vd-setrow-ico' }, ico('sliders', 20)),
      el('span', { class: 'vd-setrow-t' }, el('small', { text: T('settings') }), rowSum),
      el('span', { class: 'vd-chev' }, ico('chev', 18)));
    b.append(section(null, row));

    // 5. Director (optional): more control for those who want it
    const det = el('details', { class: 'more vd-director' });
    if (load('director_open', false)) det.open = true;
    det.addEventListener('toggle', () => save('director_open', det.open));
    const count = el('span', { class: 'vd-dir-count' });
    const updateCount = () => { const n = directorChanged(); count.textContent = n ? T('changed_n', { n }) : ''; count.hidden = !n; };
    const pick = (key, list, prefix) => chips(T(key), list.map((v) => [v, T(prefix + v)]), choice[key], (v) => { choice[key] = v; remember(); updateCount(); syncStyles(); });
    const musicRow = field(T('music_style'), pick('music', opts.music || ['calm'], 'mu_'));
    const inner = el('div', { class: 'vd-director-in' },
      field(T('speed'), pick('speed', opts.speeds || ['normal'], 'sp_')),
      field(T('look'), pick('look', opts.looks || ['auto'], 'lk_')),
      field(T('light'), pick('light', opts.lights || ['auto'], 'lt_')),
      musicRow);
    if (creator.kind === 'product') {
      const note = el('textarea', { class: 'input vd-note', id: 'vdNote', rows: 2, maxlength: opts.admin ? 500 : 300, placeholder: T('ph_details'), dir: 'auto' });
      note.value = choice.note || '';
      note.addEventListener('input', () => { choice.note = note.value; updateCount(); saveDraft(); });
      inner.append(el('label', { class: 'vd-field-label', for: 'vdNote', text: T('details') }), note);
    }
    const avoid = el('input', { type: 'text', class: 'input vd-avoid', id: 'vdAvoid', maxlength: 200, placeholder: T('ph_avoid'), dir: 'auto' });
    avoid.value = choice.avoid || '';
    avoid.addEventListener('input', () => { choice.avoid = avoid.value; updateCount(); saveDraft(); });
    inner.append(el('label', { class: 'vd-field-label', for: 'vdAvoid', text: T('avoid') }), avoid,
      el('button', { type: 'button', class: 'vd-reset', text: T('reset'), onclick: () => {
        Object.assign(choice, DIRECTOR_DEFAULTS, { avoid: '', note: '' }); remember(); renderForm();
      } }));
    det.append(el('summary', {}, el('span', { class: 'vd-dir-title' }, ico('wand', 18), el('span', {}, el('strong', { class: 'more-title', text: T('director') }),
      el('small', { class: 'hint', text: T('director_sub') }))), count), inner);
    b.append(det);

    // 6. Price + Make video, always in reach
    const priceSlot = el('div', { class: 'vd-bar-price' });
    const go = el('button', { type: 'button', class: 'btn btn-primary vd-go' });
    b.append(el('div', { class: 'vd-bar' }, priceSlot, go));
    function refreshPrice() {
      const { box, ok } = priceBox();
      priceSlot.innerHTML = ''; priceSlot.append(box);
      if (ok) {
        go.textContent = T('make');
        go.onclick = () => {
          const problem = creatorProblem();
          if (problem) { renderForm(problem); topOfForm(); return; }
          renderConfirm();
        };
      } else { go.textContent = T('buy'); go.onclick = () => { location.href = 'buy.html'; }; }
    }
    // After the settings sheet closes: bring the row, the price and the music choice up to date.
    function syncAll() {
      rowSum.textContent = settingsLine();
      musicRow.hidden = !hasSound();
      updateCount();
      refreshPrice();
    }
    syncAll();
  }

  function remember() {
    save('choice', {
      motion: choice.motion, camera: choice.camera, model: choice.model, level: choice.level, seconds: choice.seconds, aspect: choice.aspect, sound: choice.sound,
      speed: choice.speed, look: choice.look, light: choice.light, music: choice.music,
    });
    saveDraft();
  }

  function renderConfirm() {
    const b = body();
    const c = quote();
    const credits = hooks.getCredits();
    const lvl = levelLabel(curLevel());
    b.innerHTML = '';
    const yes = el('button', { type: 'button', class: 'btn btn-primary', text: T('confirm_yes') });
    const pic = creator.slots[0];
    b.append(...[
      el('h3', { class: 'vd-confirm-title', text: T('confirm_title') }),
      pic && pic.url ? el('img', { class: 'vd-thumb', src: pic.url, alt: '' }) : null,
      el('p', { class: 'vd-summary', text: summaryLine(lvl) }),
      creator.kind !== 'product' && (creator.prompt || '').trim() ? el('p', { class: 'vd-confirm-prompt', dir: 'auto', text: '“' + creator.prompt.trim() + '”' }) : null,
      el('p', { class: 'vd-confirm-price' }, el('strong', { text: T('price', { c }) }),
        opts.admin ? null : document.createTextNode(' ' + T('approx', { a: round10(c * opts.dzd_per_credit.low), b: round10(c * opts.dzd_per_credit.high) }))),
      opts.admin ? el('p', { class: 'hint', text: T('admin_free', { usd: usd() }) })
        : el('p', { text: T('confirm_used', { c, m: credits - c }) }),
      el('p', { class: 'hint', text: T('confirm_wait') }),
      el('div', { class: 'vd-confirm-actions' }, el('button', { type: 'button', class: 'btn btn-ghost', text: T('cancel'), onclick: () => renderForm() }), yes),
    ].filter(Boolean));
    topOfForm();
    yes.addEventListener('click', async () => {
      // Lock at once: a second tap cannot start a second video.
      if (yes.disabled) return;
      yes.disabled = true;
      yes.textContent = '…';
      askToNotify();
      try {
        const r = creator.kind === 'product'
          ? await api('/api/videos', {
            method: 'POST',
            body: {
              generation_id: pic.gen, model: choice.model, level: choice.level, seconds: choice.seconds, motion: choice.motion, sound: choice.sound, credits: c,
              note: choice.note || '', avoid: choice.avoid || '', speed: choice.speed, look: choice.look, light: choice.light, music: choice.music,
            },
          })
          : await api('/api/videos', { method: 'POST', form: creatorForm(c) });
        hooks.setCredits(r.credits);
        videos.unshift(r.video);
        if (creator.kind !== 'product') recentPrompts().add(creator.prompt);
        creator = { kind: creator.kind, prompt: '', slots: [] };   // ready for the next one
        choice.note = ''; choice.avoid = '';
        clearDraft();
        renderForm();
        renderList(T('started'));
        schedulePoll();
        if (hooks.onStarted) hooks.onStarted();
      } catch (err) {
        renderForm(err.status === 409 ? T('changed') : err.message);
        topOfForm();
      }
    });
  }

  // ---------- Ways to start: product picture / description / your pictures / first & last frame ----------
  // Ready-made starting points for the description box (tap one to fill it, change the words after).
  const IDEAS = [
    { id: 'perfume', name: { en: 'Perfume', fr: 'Parfum', ar: 'عطر' }, prompt: {
      en: 'A glass perfume bottle on wet black stone, slow push in, soft golden light, gentle mist',
      fr: 'Un flacon de parfum en verre sur une pierre noire mouillée, travelling avant lent, lumière dorée douce, légère brume',
      ar: 'زجاجة عطر زجاجية على حجر أسود مبلل، حركة كاميرا بطيئة نحو الأمام، ضوء ذهبي ناعم، ضباب خفيف' } },
    { id: 'coffee', name: { en: 'Coffee', fr: 'Café', ar: 'قهوة' }, prompt: {
      en: 'A steaming cup of coffee on a wooden table next to a rainy window, cozy morning mood, slow camera move',
      fr: 'Une tasse de café fumante sur une table en bois près d\'une fenêtre pluvieuse, ambiance matinale chaleureuse, mouvement de caméra lent',
      ar: 'فنجان قهوة يتصاعد منه البخار على طاولة خشبية بجانب نافذة ماطرة، أجواء صباحية دافئة، حركة كاميرا بطيئة' } },
    { id: 'mountains', name: { en: 'Mountains', fr: 'Montagnes', ar: 'جبال' }, prompt: {
      en: 'A drone shot flying over green mountains and a calm lake at sunrise, cinematic, golden light',
      fr: 'Une prise de vue de drone au-dessus de montagnes vertes et d\'un lac calme au lever du soleil, cinématographique, lumière dorée',
      ar: 'لقطة بطائرة مسيّرة فوق جبال خضراء وبحيرة هادئة عند الشروق، سينمائية، ضوء ذهبي' } },
    { id: 'fashion', name: { en: 'Fashion', fr: 'Mode', ar: 'أزياء' }, prompt: {
      en: 'A model in an elegant outfit walking down a bright street, slow motion, cinematic, soft sunlight',
      fr: 'Un mannequin en tenue élégante qui marche dans une rue lumineuse, ralenti, cinématographique, lumière douce du soleil',
      ar: 'عارضة بلباس أنيق تمشي في شارع مشرق، حركة بطيئة، سينمائي، ضوء شمس ناعم' } },
    { id: 'juice', name: { en: 'Fresh juice', fr: 'Jus frais', ar: 'عصير' }, prompt: {
      en: 'Fresh orange juice splashing into a glass, bright studio, macro shot, slow motion',
      fr: 'Du jus d\'orange frais qui éclabousse dans un verre, studio lumineux, plan macro, ralenti',
      ar: 'عصير برتقال طازج يتناثر في كأس، استوديو مضيء، لقطة مقرّبة، حركة بطيئة' } },
    { id: 'city', name: { en: 'Night city', fr: 'Ville de nuit', ar: 'مدينة ليلاً' }, prompt: {
      en: 'A rainy neon city street at night, reflections on the road, slow tracking shot, cinematic',
      fr: 'Une rue de ville sous la pluie, la nuit, néons, reflets sur la chaussée, travelling lent, cinématographique',
      ar: 'شارع في مدينة ماطرة ليلاً بأضواء النيون، انعكاسات على الطريق، حركة كاميرا بطيئة، سينمائي' } },
  ];
  const recentPrompts = () => (window.LamsaUI ? window.LamsaUI.recent('video', 6) : { list: () => [], add() {}, clear() {} });

  const KINDS = [['product', 'product'], ['text', 'text'], ['refs', 'refs'], ['frames', 'frames']];
  const slotCount = () => ({ product: 1, refs: opts.max_refs || 4, frames: 2 }[creator.kind] || 0);

  function slotView(i) {
    const item = creator.slots[i];
    const title = creator.kind === 'product' ? T('pic_product') : creator.kind === 'frames' ? T(i === 0 ? 'first' : 'last') : T('pic_n', { n: i + 1 });
    if (item) {
      return el('div', { class: 'vd-slot vd-slot-full' },
        el('span', { class: 'vd-slot-title', text: title }),
        el('img', { class: 'vd-slot-img', src: item.url, alt: title }),
        el('button', { type: 'button', class: 'vd-slot-x', 'aria-label': T('remove') + ' · ' + title, text: '×', onclick: () => {
          if (item.file && item.url) URL.revokeObjectURL(item.url);
          if (creator.kind === 'refs') creator.slots.splice(i, 1); else creator.slots[i] = null;
          saveDraft();
          renderForm();
        } }));
    }
    // Empty: one large tile. Product videos go straight to "My pictures" (the server accepts only those).
    return el('button', { type: 'button', class: 'vd-slot vd-slot-add', onclick: () => addPicture(i, title) },
      el('span', { class: 'vd-slot-title', text: title }),
      el('span', { class: 'vd-slot-plus' }, ico('plus', 26)),
      el('strong', { text: T('add_pic') }),
      el('small', { text: creator.kind === 'product' ? T('from_mine') : T('add_sub') }));
  }

  // Where does the picture come from? Camera / this phone / "My pictures". The file rows are real labels around
  // file inputs, so the phone's picker opens from the tap itself.
  function addPicture(i, title) {
    if (creator.kind === 'product') { renderPicker(i); return; }
    UI.sheet((sheet, close) => {
      sheet.append(el('span', { class: 'lx-grab', 'aria-hidden': 'true' }), el('div', { class: 'lx-sh-title', dir: 'auto', text: title }));
      const fileRow = (key, icon, camera) => {
        const f = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
        if (camera) f.setAttribute('capture', 'environment');
        f.addEventListener('change', () => { const file = f.files && f.files[0]; close(null); if (file) takeFile(i, file); });
        return el('label', { class: 'lx-row' }, ico(icon, 20), el('span', { class: 'lx-row-t' }, el('span', { text: T(key) })), f);
      };
      sheet.append(el('div', { class: 'lx-rows' },
        fileRow('take_photo', 'camera', true),
        fileRow('from_device', 'upload', false),
        el('button', { type: 'button', class: 'lx-row', onclick: () => close('mine') }, ico('image', 20), el('span', { class: 'lx-row-t' }, el('span', { text: T('from_mine') })))));
    }, title).then((v) => { if (v === 'mine') renderPicker(i); });
  }
  async function takeFile(i, f) {
    UI.toast(T('reading'));
    try {
      const file = await shrink(f);
      creator.slots[i] = { file, url: URL.createObjectURL(file) };
      saveDraft();
      renderForm();
    } catch (err) { renderForm(err.message); }
  }

  // Big phone photos are made smaller before upload (the server takes up to 8 MB).
  async function shrink(file) {
    if (!/^image\//.test(file.type)) throw new Error(T('need_pic'));
    if (file.size <= 3 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(T('need_pic')));
      im.src = URL.createObjectURL(file);
    });
    const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9));
    return new File([blob], 'picture.jpg', { type: 'image/jpeg' });
  }

  async function pictures() {
    if (!myPictures) myPictures = await api('/api/generations');
    return myPictures;
  }

  async function renderPicker(i) {
    const b = body();
    b.innerHTML = '';
    b.append(el('div', { class: 'vd-pick-head' },
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => renderForm() }, ico('back'), el('span', { text: T('back') })),
      el('h3', { class: 'vd-h', text: T('pick_title') })));
    const grid = el('div', { class: 'vd-pick-grid' }, el('span', { class: 'vd-spin', 'aria-hidden': 'true' }));
    b.append(grid);
    topOfForm();
    let list;
    try { list = await pictures(); } catch (err) { renderForm(err.message); return; }
    if (creator.kind === 'product') list = list.filter((g) => g.style !== 'free');
    grid.innerHTML = '';
    if (!list.length) grid.append(el('p', { class: 'hint', text: T('pick_empty') }));
    list.forEach((g) => {
      grid.append(el('button', { type: 'button', class: 'vd-pick', onclick: () => {
        creator.slots[i] = { gen: g.id, url: g.preview_url, product: g.style !== 'free' };
        saveDraft();
        renderForm();
      } }, el('img', { src: g.preview_url, alt: '', loading: 'lazy' })));
    });
  }

  // What is missing before the video can be made (shown above the form), or ''.
  function creatorProblem() {
    const text = (creator.prompt || '').trim();
    if (creator.kind === 'product') return creator.slots[0] ? '' : T('need_product');
    if (creator.kind !== 'frames' && text.length < 5) return T('need_prompt');
    if (creator.kind === 'refs' && !creator.slots.some(Boolean)) return T('need_pic');
    if (creator.kind === 'frames' && !creator.slots[0]) return T('need_first');
    return '';
  }

  function creatorForm(credits) {
    const f = new FormData();
    f.append('kind', creator.kind);
    f.append('model', choice.model);
    f.append('prompt', (creator.prompt || '').trim());
    f.append('level', choice.level);
    f.append('seconds', String(choice.seconds));
    f.append('aspect', choice.aspect);
    f.append('sound', choice.sound ? '1' : '0');
    ['camera', 'speed', 'look', 'light', 'music', 'avoid'].forEach((k) => f.append(k, choice[k] || ''));
    f.append('credits', String(credits));
    creator.slots.slice(0, slotCount()).forEach((item, i) => {
      if (!item) return;
      if (item.file) f.append('img' + i, item.file, item.file.name || 'picture.jpg');
      else if (item.gen) f.append('img' + i + '_gen', item.gen);
    });
    return f;
  }

  function summaryLine(lvl) {
    const shape = creator.kind === 'text' || creator.kind === 'refs' ? choice.aspect : T('auto');
    const how = creator.kind === 'product' ? `${T('k_product')} · ${T('m_' + choice.motion)}` : `${T('k_' + creator.kind)} · ${T('c_' + choice.camera)}`;
    const extra = [
      choice.speed !== 'normal' ? T('sp_' + choice.speed) : '',
      choice.look !== 'auto' ? T('lk_' + choice.look) : '',
      choice.light !== 'auto' ? T('lt_' + choice.light) : '',
      choice.sound || curModel().sound === 'always' ? T('mu_' + choice.music) : T('no_music'),
    ].filter(Boolean);
    return [how, modelInfo(choice.model).tag, lvl, T('secs', { n: choice.seconds }), shape, ...extra].join(' · ');
  }

  // Opens the video studio's form; preset = { kind, slots, prompt, choice } (a picture's 🎬 button, or "Make another").
  async function startStudio(preset) {
    opts = await api('/api/videos/options');
    const saved = load('choice', {});
    const has = (list, v, d) => ((list || []).includes(v) ? v : d);
    choice = { model: (opts.models || []).some((m) => m.id === saved.model) ? saved.model : (opts.default_model || 'wan-3.0') };
    const lens = lengths();
    const want = saved.seconds || 5;
    choice = {
      model: choice.model,
      motion: has(opts.motions, saved.motion, opts.motions[0]),
      camera: has(opts.cameras, saved.camera, 'auto'),
      level: saved.level || 'standard',
      seconds: lens.reduce((a, n) => (Math.abs(n - want) < Math.abs(a - want) ? n : a), lens[0]),
      aspect: opts.aspects.includes(saved.aspect) ? saved.aspect : '9:16',
      sound: saved.sound !== false,
      speed: has(opts.speeds, saved.speed, 'normal'),
      look: has(opts.looks, saved.look, 'auto'),
      light: has(opts.lights, saved.light, 'auto'),
      music: has(opts.music, saved.music, 'calm'),
      note: '', avoid: '',
    };
    // "Make another": the settings of an earlier video.
    const pc = (preset && preset.choice) || null;
    if (pc) {
      if ((opts.models || []).some((m) => m.id === pc.model)) choice.model = pc.model;
      if (pc.level) choice.level = pc.level;
      if (pc.seconds) choice.seconds = pc.seconds;
      if (opts.aspects.includes(pc.aspect)) choice.aspect = pc.aspect;
      if (typeof pc.sound === 'boolean') choice.sound = pc.sound;
      if (pc.motion && (opts.motions || []).includes(pc.motion)) choice.motion = pc.motion;
      if (pc.note) choice.note = String(pc.note).slice(0, 300);
    }
    fitModel();
    const kinds = KINDS.map((k) => k[0]);
    const kind = preset && kinds.includes(preset.kind) ? preset.kind : (kinds.includes(load('kind', '')) ? load('kind', '') : 'product');
    creator = { kind, prompt: (preset && preset.prompt) || '', slots: (preset && preset.slots) || [] };
    draftNote = null;
    if (!preset) { restoreDraft(kinds); fitModel(); }
    renderForm();
  }

  // ---------- My videos ----------
  const UI = window.LamsaUI;
  const BUSY = ['starting', 'running', 'saving'];
  const isBusy = (v) => BUSY.includes(v.status);
  let vFilter = 'all';
  let vSelecting = false;
  const vPicked = new Set();
  let vViewer = null;
  let lastSig = '';
  const CAN_SHARE_VIDEO = (() => {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.mp4', { type: 'video/mp4' })] })); } catch (e) { return false; }
  })();

  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // What is written under a video: the customer's own words, or what kind of video it is.
  function videoTitle(v) {
    const idea = (v.idea || '').replace(/\s+/g, ' ').trim();
    if (idea) return idea;
    return KIND_SUB[v.motion] ? T(KIND_SUB[v.motion]) : T('m_' + v.motion);
  }
  const levelText = (v) => (v.level === 'animate' ? '' : `${T('lv_' + v.level)} ${resLabel(v.resolution || '')}`.trim());
  const shapeText = (v) => (v.aspect === 'auto' ? T('auto') : v.aspect);
  // Pieces like "720p" and "9:16" are kept in their own bidi islands so Arabic text cannot shuffle them.
  function line(tokens, cls) {
    const n = el('span', { class: cls || 'gx-sub' });
    tokens.filter(Boolean).forEach((tk, i) => { if (i) n.append(' · '); n.append(el('bdi', { text: tk })); });
    return n;
  }
  const visibleVideos = () => (vFilter === 'fav' ? videos.filter((v) => v.fav) : videos);
  const cardOf = (id) => document.querySelector(`.gx-vid[data-id="${id}"]`);

  // A first frame for videos that were not made from one of the customer's pictures: shown only when it scrolls near.
  const lazy = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.src = e.target.dataset.src; lazy.unobserve(e.target); }
    }), { rootMargin: '300px' })
    : null;
  function frameOf(frame, url) {
    const vid = el('video', { class: 'gx-vthumb', preload: 'metadata', tabindex: '-1', 'aria-hidden': 'true' });
    vid.muted = true;
    vid.setAttribute('playsinline', '');
    frame.classList.add('is-loading');
    const ready = () => frame.classList.remove('is-loading', 'is-broken');
    vid.addEventListener('loadeddata', ready);
    vid.addEventListener('loadedmetadata', ready);
    vid.addEventListener('error', () => { frame.classList.remove('is-loading'); frame.classList.add('is-broken'); });
    // Some phones never load a video that is not playing (to save data). Stop the shimmer then: the tile still opens the video.
    setTimeout(() => frame.classList.remove('is-loading'), 5000);
    if (lazy) { vid.dataset.src = url + '#t=0.1'; lazy.observe(vid); } else vid.src = url + '#t=0.1';
    frame.append(vid);
  }

  async function toggleFav(v) {
    const on = !v.fav;
    v.fav = on;
    syncFav(v);
    try { await UI.favorite(v.id, on); } catch (err) { v.fav = !on; syncFav(v); UI.toast(err.message); }
  }
  function syncFav(v) {
    const heart = document.querySelector(`.gx-vid[data-id="${v.id}"] .gx-fav`);
    if (heart) { heart.setAttribute('aria-pressed', String(!!v.fav)); heart.setAttribute('aria-label', UI.T(v.fav ? 'fav_del' : 'fav_add')); }
    if (vFilter === 'fav' && !v.fav) renderList(null, true); else renderBar();
    if (vViewer) vViewer.refresh();
  }

  function renderBar() {
    const bar = hooks.list && hooks.list.querySelector('.gx-bar');
    if (!bar) return;
    bar.replaceChildren(
      UI.chips([
        { id: 'all', label: UI.T('all'), count: videos.length },
        { id: 'fav', label: UI.T('favorites'), count: videos.filter((v) => v.fav).length, icon: 'heart' },
      ], vFilter, (id) => { vFilter = id; renderList(null, true); }),
      el('button', { type: 'button', class: 'gx-chip gx-select', 'aria-pressed': String(vSelecting), onclick: () => setSelecting(!vSelecting) },
        UI.icon('select', 16), el('span', { text: UI.T(vSelecting ? 'done' : 'select') })),
    );
  }

  function videoTile(v) {
    const done = v.status === 'done';
    const failed = v.status === 'failed';
    const frame = el('div', { class: 'gx-media' });
    const card = el('article', { class: 'gx-card gx-vid' + (vPicked.has(v.id) ? ' is-picked' : '') + (done || failed ? '' : ' gx-nosel'), 'data-id': v.id }, frame);
    const check = el('span', { class: 'gx-check', 'aria-hidden': 'true' }, UI.icon('check', 16));
    const heart = el('button', {
      type: 'button', class: 'gx-fav', 'aria-pressed': String(!!v.fav), 'aria-label': UI.T(v.fav ? 'fav_del' : 'fav_add'), onclick: () => toggleFav(v),
    }, UI.icon('heart', 18));

    if (done) {
      if (v.preview_url) { frame.append(...UI.thumb(v.preview_url)); UI.watch(frame, frame.querySelector('.gx-img')); } else frameOf(frame, v.video_url);
      frame.append(
        el('button', { type: 'button', class: 'gx-open', 'aria-label': UI.T('open_vid') + ': ' + videoTitle(v), onclick: () => (vSelecting ? togglePick(v) : openVideo(v)) }),
        el('span', { class: 'gx-play', 'aria-hidden': 'true' }, UI.icon('play', 22)),
        heart, check,
        el('span', { class: 'gx-tag', text: modelInfo(v.model).tag }),
        el('span', { class: 'gx-badge', text: fmtTime(v.seconds * 1000) }),
      );
    } else if (failed) {
      frame.append(
        el('div', { class: 'gx-failed' }, UI.icon('alert', 26), el('strong', { text: UI.T('v_failed') }), el('small', { text: UI.T('v_failed_sub') })),
        el('button', { type: 'button', class: 'gx-open', 'aria-label': UI.T('v_failed'), onclick: () => (vSelecting ? togglePick(v) : videoMenu(v)) }),
        check,
      );
    } else {
      if (v.preview_url) frame.append(...UI.thumb(v.preview_url));
      const play = window.LamsaGames ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm vd-play', onclick: () => LamsaGames.open() }, ico('play'), el('span', { text: T('play') })) : null;
      frame.append(el('div', { class: 'gx-making', role: 'status' },
        el('span', { class: 'vd-spin', 'aria-hidden': 'true' }), el('strong', { text: UI.T('v_making') }),
        el('span', { class: 'vd-timer', 'data-start': v.created_at, text: fmtTime(Date.now() - v.created_at) }),
        el('small', { text: T('making_hint') }), play));
    }

    card.append(el('div', { class: 'gx-foot' },
      el('div', { class: 'gx-cap' }, el('span', { class: 'gx-title', dir: 'auto', text: videoTitle(v) }),
        line([modelInfo(v.model).tag, levelText(v), shapeText(v)].filter((x, i) => (done ? i > 0 : true)))),
      done || failed ? el('button', { type: 'button', class: 'gx-ibtn', 'aria-label': UI.T('more'), onclick: () => videoMenu(v) }, UI.icon('more', 20)) : null));
    return card;
  }

  // note: a short message shown at the bottom. force: draw again even when nothing changed.
  function renderList(note, force) {
    const box = hooks.list;
    if (!box) return;
    if (hooks.onList) hooks.onList(videos);
    if (note) UI.toast(note);
    const sig = JSON.stringify([videos.map((v) => [v.id, v.status, !!v.fav]), vFilter, vSelecting]);
    if (!force && sig === lastSig && box.childElementCount) return;   // the 5-second check changed nothing: do not flash the page
    lastSig = sig;
    if (lazy) lazy.disconnect();
    if (!videos.length) {
      vSelecting = false;
      renderSelBar();
      box.replaceChildren(el('div', { class: 'gx-empty' }, el('p', { class: 'hint', text: T('no_videos') }),
        hooks.showMake ? el('button', { type: 'button', class: 'btn btn-primary', text: T('tab_make'), onclick: () => hooks.showMake() }) : null));
      return;
    }
    const parts = [el('div', { class: 'gx-bar' })];
    const list = visibleVideos();
    if (!list.length) parts.push(el('p', { class: 'gx-note', text: UI.T('no_favs_vid') }));
    UI.groupByDay(list, (v) => v.created_at).forEach((grp) => {
      parts.push(el('h3', { class: 'gx-day', text: grp.label }), el('div', { class: 'gx-grid' }, ...grp.items.map(videoTile)));
    });
    const wrap = el('div', { class: vSelecting ? 'is-select' : '' }, ...parts);
    box.replaceChildren(wrap);
    renderBar();
    renderSelBar();
  }

  // ----- "…" menu, delete, make another -----
  const remixable = (v) => v.status === 'done' && !['refs', 'frames'].includes(v.motion) && (v.motion === 'text' || (!!v.generation_id && !!v.preview_url));

  async function videoMenu(v, fromViewer) {
    const done = v.status === 'done';
    const id = await UI.menu({
      title: videoTitle(v),
      items: [
        !fromViewer && done && CAN_SHARE_VIDEO ? { id: 'share', icon: 'share', label: T('share') } : null,
        !fromViewer && done ? { id: 'download', icon: 'download', label: T('download'), href: v.video_url + '?download=1' } : null,
        remixable(v) ? { id: 'again', icon: 'video', label: UI.T('v_again') } : null,
        { id: 'delete', icon: 'trash', label: T('del'), danger: true },
      ],
    });
    if (id === 'share') shareVideo(v);
    else if (id === 'again') again(v);
    else if (id === 'delete' && (await UI.confirm({ title: T('del'), text: T('del_q'), yes: T('del'), danger: true }))) remove(v);
  }

  async function remove(v) {
    try {
      await api(`/api/videos/${v.id}`, { method: 'DELETE' });
      videos = videos.filter((x) => x.id !== v.id);
      vPicked.delete(v.id);
      if (vViewer) vViewer.remove(v.id);
      renderList(null, true);
    } catch (err) { UI.toast(err.message); }
  }

  // Opens the Make tab with this video's settings (and its picture or words) already chosen.
  async function again(v) {
    if (vViewer) vViewer.close();
    const product = v.motion !== 'text';
    try {
      await startStudio({
        kind: product ? 'product' : 'text',
        slots: product ? [{ gen: v.generation_id, url: v.preview_url, product: true }] : [],
        prompt: product ? '' : v.idea || '',
        choice: { model: v.model, level: v.level, seconds: v.seconds, aspect: v.aspect, sound: v.sound, motion: product ? v.motion : null, note: product ? v.idea : '' },
      });
      if (hooks.showMake) hooks.showMake();
    } catch (err) { UI.toast(err.message); }
  }

  function downloadVideo(v) {
    const a = el('a', { href: v.video_url + '?download=1', download: '' });
    document.body.append(a);
    a.click();
    a.remove();
  }
  async function shareVideo(v) {
    try {
      UI.toast(UI.T('preparing'));
      const res = await fetch(v.video_url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('fetch');
      const file = new File([await res.blob()], `lamsa-video-${v.id.slice(0, 8)}.mp4`, { type: 'video/mp4' });
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      downloadVideo(v);
    }
  }

  // ----- Full-screen player -----
  function openVideo(v) {
    const list = visibleVideos().filter((x) => x.status === 'done');
    vViewer = UI.viewer({
      label: T('mine'),
      items: list,
      index: Math.max(0, list.findIndex((x) => x.id === v.id)),
      title: videoTitle,
      sub: (x) => [modelInfo(x.model).tag, levelText(x), shapeText(x)],
      render: playerSlide,
      actions: (x) => [
        { id: 'main', icon: CAN_SHARE_VIDEO ? 'share' : 'download', label: T(CAN_SHARE_VIDEO ? 'share' : 'download'), primary: true, onClick: () => (CAN_SHARE_VIDEO ? shareVideo(x) : downloadVideo(x)) },
        { id: 'fav', icon: 'heart', label: UI.T(x.fav ? 'fav_del' : 'fav_add'), pressed: !!x.fav, onClick: () => toggleFav(x) },
        CAN_SHARE_VIDEO ? { id: 'dl', icon: 'download', label: T('download'), onClick: () => downloadVideo(x) } : null,
        { id: 'more', icon: 'more', label: UI.T('more'), onClick: () => videoMenu(x, true) },
      ],
      onClose: () => { vViewer = null; },
    });
  }

  function playerSlide(v, slide, ctl) {
    const wrap = el('div', { class: 'lx-player' });
    const video = el('video', { class: 'lx-video', preload: 'auto', poster: v.preview_url || undefined, src: v.video_url });
    video.setAttribute('playsinline', '');
    video.muted = !!ctl.state.muted;
    const playBtn = el('button', { type: 'button' });
    const cur = el('span', { class: 'lx-time', text: '0:00' });
    const total = el('span', { class: 'lx-time', text: fmtTime(v.seconds * 1000) });
    const scrub = el('input', { type: 'range', class: 'lx-scrub', min: '0', max: '1000', step: '1', value: '0', 'aria-label': UI.T('v_seek') });
    const muteBtn = el('button', { type: 'button' });
    const fsBtn = el('button', { type: 'button', 'aria-label': UI.T('v_full') }, UI.icon('expand', 20));
    wrap.append(
      el('div', { class: 'lx-vbox' }, video, el('span', { class: 'lx-bigplay', 'aria-hidden': 'true' }, UI.icon('play', 30))),
      el('div', { class: 'lx-ctl', 'data-noswipe': '' }, playBtn, cur, scrub, total, muteBtn, fsBtn));
    slide.append(wrap);

    const paintPlay = () => {
      const playing = !video.paused && !video.ended;
      wrap.classList.toggle('is-playing', playing);
      playBtn.replaceChildren(UI.icon(playing ? 'pause' : 'play', 22));
      playBtn.setAttribute('aria-label', UI.T(playing ? 'v_pause' : 'v_play'));
    };
    const paintMute = () => {
      muteBtn.replaceChildren(UI.icon(video.muted ? 'muted' : 'volume', 20));
      muteBtn.setAttribute('aria-label', UI.T(video.muted ? 'v_unmute' : 'v_mute'));
    };
    const toggle = () => { if (video.paused || video.ended) video.play().catch(() => paintPlay()); else video.pause(); };
    let scrubbing = false;
    const paintScrub = (p) => { scrub.value = String(p); scrub.style.setProperty('--p', (p / 10) + '%'); };

    ['play', 'pause', 'ended'].forEach((ev) => video.addEventListener(ev, paintPlay));
    video.addEventListener('timeupdate', () => {
      const d = video.duration || v.seconds;
      if (!scrubbing && d) paintScrub(Math.min(1000, Math.round((video.currentTime / d) * 1000)));
      cur.textContent = fmtTime(video.currentTime * 1000);
    });
    video.addEventListener('loadedmetadata', () => { if (isFinite(video.duration)) total.textContent = fmtTime(video.duration * 1000); });
    scrub.addEventListener('input', () => {
      scrubbing = true;
      paintScrub(Number(scrub.value));
      if (video.duration) video.currentTime = (Number(scrub.value) / 1000) * video.duration;
    });
    scrub.addEventListener('change', () => { scrubbing = false; });
    playBtn.addEventListener('click', toggle);
    muteBtn.addEventListener('click', () => { video.muted = !video.muted; ctl.state.muted = video.muted; paintMute(); });
    fsBtn.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    });
    // A tap plays or pauses; a swipe to the next video must not.
    let downX = 0;
    video.addEventListener('pointerdown', (e) => { downX = e.clientX; });
    video.addEventListener('click', (e) => { if (Math.abs(e.clientX - downX) < 10) toggle(); });
    const onKey = (e) => {
      if (e.code !== 'Space' || /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(e.target.tagName) || document.querySelector('.lx-sheet')) return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener('keydown', onKey);
    paintPlay();
    paintMute();
    video.play().catch(() => paintPlay());   // blocked autoplay: the big play button is there

    return () => {
      document.removeEventListener('keydown', onKey);
      if (document.fullscreenElement === wrap) document.exitFullscreen();
      video.pause();
      video.removeAttribute('src');
      video.load();   // lets go of the download
    };
  }

  // ----- Select several to delete -----
  function setSelecting(on) {
    vSelecting = on;
    vPicked.clear();
    renderList(null, true);
  }
  function togglePick(v) {
    if (vPicked.has(v.id)) vPicked.delete(v.id); else vPicked.add(v.id);
    const c = cardOf(v.id);
    if (c) c.classList.toggle('is-picked', vPicked.has(v.id));
    renderSelBar();
  }
  function renderSelBar() {
    let bar = document.getElementById('vSelBar');
    if (!bar) { bar = el('div', { class: 'gx-selbar', id: 'vSelBar', hidden: true }); document.body.append(bar); }
    const show = vSelecting && hooks.list && !hooks.list.hidden;
    document.body.classList.toggle('gx-selecting', !!show);
    bar.hidden = !show;
    if (!show) { bar.replaceChildren(); return; }
    const n = vPicked.size;
    bar.replaceChildren(
      el('span', { class: 'gx-count', text: n ? UI.T('selected', { n }) : UI.T('sel_vid') }),
      el('button', { type: 'button', class: 'btn btn-ghost lx-danger-text', disabled: n === 0 || undefined, onclick: deleteMany }, UI.icon('trash', 18), el('span', { class: 'gx-lbl', text: T('del') })));
  }
  async function deleteMany() {
    const list = videos.filter((v) => vPicked.has(v.id));
    if (!list.length) return;
    if (!(await UI.confirm({ title: T('del'), text: UI.T('del_vids', { n: list.length }), yes: T('del'), danger: true }))) return;
    let failed = 0;
    for (const v of list) {
      try { await api(`/api/videos/${v.id}`, { method: 'DELETE' }); videos = videos.filter((x) => x.id !== v.id); } catch (e) { failed += 1; }
    }
    vPicked.clear();
    vSelecting = false;
    renderList(null, true);
    UI.toast(failed ? UI.T('failed_n', { n: failed }) : UI.T('deleted_n', { n: list.length }));
  }

  // ---------- "Tell me when it is ready" ----------
  // Page open: a toast and a short buzz. Page in the background: a ✓ in the tab title and, if allowed, a browser
  // notification. Coming back to the page after a long wait shows the toast at once.
  const canNotify = () => { try { return 'Notification' in window && Notification.permission === 'granted'; } catch (e) { return false; } };
  let baseTitle = null;
  function askToNotify() {   // once, from the tap on "Yes, make it"
    try {
      if ('Notification' in window && Notification.permission === 'default' && !load('notify_asked', false)) {
        save('notify_asked', true);
        Notification.requestPermission();
      }
    } catch (e) { /* not supported */ }
  }
  function readyAlert(list) {
    const ok = list.some((v) => v.status === 'done');
    const msg = ok ? T('ready') : T('fail_n');
    UI.toast(msg);
    try { if (navigator.vibrate) navigator.vibrate([90, 60, 90]); } catch (e) { /* ignore */ }
    if (!document.hidden) return;
    if (baseTitle === null) { baseTitle = document.title; document.title = '✓ ' + baseTitle; }
    if (!canNotify()) return;
    try {   // phones without a service worker refuse this; the tab title and the toast still work
      const n = new Notification(msg, { body: ok ? T('ready_body') : '', icon: 'assets/icons/icon-192.png', tag: 'lamsa-video' });
      n.onclick = () => { window.focus(); if (hooks.showMine) hooks.showMine(); n.close(); };
    } catch (e) { /* ignore */ }
  }

  async function refresh() {
    try {
      const r = await api('/api/videos');
      const wasBusy = videos.filter(isBusy).map((v) => v.id);
      videos = r.videos;
      hooks.setCredits(r.credits);
      renderList();
      if (drawLast) drawLast();
      // A video that was being made is done (or failed): say so, and tell someone playing a game while waiting.
      const finished = videos.filter((v) => wasBusy.includes(v.id) && (v.status === 'done' || v.status === 'failed'));
      if (finished.length) {
        readyAlert(finished);
        if (window.LamsaGames) LamsaGames.done(finished.some((v) => v.status === 'done'));
      }
    } catch (e) { /* offline: try again later */ }
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    // In the background the check only runs when notifications are allowed (and less often).
    if (videos.some(isBusy)) pollTimer = setTimeout(() => { if (!document.hidden || canNotify()) refresh(); else schedulePoll(); }, document.hidden ? 10000 : 5000);
  }
  setInterval(() => {
    document.querySelectorAll('.vd-timer').forEach((t) => { t.textContent = fmtTime(Date.now() - Number(t.dataset.start)); });
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (baseTitle !== null) { document.title = baseTitle; baseTitle = null; }
    if (videos.some(isBusy)) refresh();
  });
  document.addEventListener('i18n:change', () => { renderList(null, true); renderEntry(); if (creator) renderForm(); });


  // Images | Video switch at the top of both studios (only shown to accounts that can see videos).
  function studioSwitch(active) {
    const link = (key, href, icon, on) => el('a', { class: 'studio-switch-opt', href, 'aria-current': on ? 'page' : null }, ico(icon, 16), el('span', { text: T(key) }));
    return el('nav', { class: 'studio-switch', 'aria-label': T('studio_title') + ' / ' + T('image_studio') },
      link('sw_images', 'app.html', 'image', active === 'images'),
      link('sw_video', 'video.html', 'video', active === 'video'));
  }
  function renderEntry() {
    const slot = hooks.entry;
    if (!slot) return;
    slot.replaceChildren(studioSwitch(hooks.active || 'images'));
    slot.hidden = false;
  }

  window.LamsaVideo = {
    T,
    // Video studio page: the form (hooks.form) and "My videos" (hooks.list).
    async initStudio(a, h, preset) {
      access = a; hooks = h || {};
      await startStudio(preset);
      await refresh();
    },
    // Image studio: only links to the video studio.
    initLinks(a, h) {
      access = a; hooks = h || {};
      renderEntry();
    },
    // The Images | Video switch on the video studio page.
    renderSwitch(slot) {
      if (!slot) return;
      const draw = () => { slot.replaceChildren(studioSwitch('video')); slot.hidden = false; };
      draw();
      document.addEventListener('i18n:change', draw);
    },
    enabled: () => !!access,
    // A video started from the Animate tab: show it in "My videos" and start checking on it.
    added(video) { videos.unshift(video); renderList(null, true); schedulePoll(); },
    // Leaving "My videos" ends select mode.
    tabChanged(mine) { if (!mine && vSelecting) setSelecting(false); else renderSelBar(); },
  };
})();
