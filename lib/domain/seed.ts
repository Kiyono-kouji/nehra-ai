import type {
  ChatSession,
  SemesterData,
  SemesterProfile,
  UserProfile,
} from '@/lib/types/domain';

export function createSampleSemesterData(aliasId = 'STUDENT_001'): SemesterData {
  return {
    user: {
      user_id: aliasId,
      privacy_protected: true,
    },
    courses: [
      { course_code: 'K3', course_name: 'Keselamatan dan Kesehatan Kerja (K3)', sks: 4, exam_date: '2026-12-09' },
      { course_code: 'PPIC', course_name: 'Production Planning & Inventory Control (PPIC)', sks: 2, exam_date: '2026-12-07' },
      { course_code: 'PEMSIS', course_name: 'Pemodelan Sistem', sks: 2, exam_date: '2026-12-08' },
      { course_code: 'AGAI', course_name: 'Agentic AI', sks: 2, exam_date: '2026-12-10' },
      { course_code: 'PSI', course_name: 'Perancangan Sistem Industri (PSI)', sks: 2, exam_date: '2026-12-11' },
      { course_code: 'PMOI', course_name: 'Perancangan & Manajemen Organisasi Industri (PMOI)', sks: 2, exam_date: '2026-12-14' },
      { course_code: 'PERPRO', course_name: 'Perancangan Produk', sks: 2, exam_date: '2026-12-15' },
      { course_code: 'TECHNO', course_name: 'Technopreneurship', sks: 3, exam_date: '2026-12-12' },
    ],
    schedule: [
      { id: 'CLS01', course_code: 'PPIC', course_name: 'Production Planning & Inventory Control (PPIC)', sks: 2, day: 'Senin', date: '2026-11-23', start_time: '08:00', end_time: '11:00', duration_min: 180, room: 'Ruang P5.03A' },
      { id: 'CLS02', course_code: 'PEMSIS', course_name: 'Pemodelan Sistem', sks: 2, day: 'Senin', date: '2026-11-23', start_time: '13:00', end_time: '15:00', duration_min: 120, room: 'Ruang P5.03A' },
      { id: 'CLS03', course_code: 'K3', course_name: 'Keselamatan dan Kesehatan Kerja (K3)', sks: 4, day: 'Selasa', date: '2026-11-24', start_time: '10:30', end_time: '13:30', duration_min: 180, room: 'Ruang P5.03A' },
      { id: 'CLS04', course_code: 'AGAI', course_name: 'Agentic AI', sks: 2, day: 'Selasa', date: '2026-11-24', start_time: '15:00', end_time: '17:00', duration_min: 120, room: 'Online' },
      { id: 'CLS05', course_code: 'PSI', course_name: 'Perancangan Sistem Industri (PSI)', sks: 2, day: 'Rabu', date: '2026-11-25', start_time: '07:30', end_time: '09:30', duration_min: 120, room: 'Ruang P7.07' },
      { id: 'CLS06', course_code: 'TECHNO', course_name: 'Technopreneurship', sks: 3, day: 'Rabu', date: '2026-11-25', start_time: '10:30', end_time: '13:30', duration_min: 180, room: 'Ruang P5.04' },
      { id: 'CLS07', course_code: 'PMOI', course_name: 'Perancangan & Manajemen Organisasi Industri (PMOI)', sks: 2, day: 'Kamis', date: '2026-11-26', start_time: '10:30', end_time: '13:30', duration_min: 180, room: 'Ruang P2.04' },
      { id: 'CLS08', course_code: 'K3', course_name: 'Keselamatan dan Kesehatan Kerja (K3) Sesi 2', sks: 4, day: 'Kamis', date: '2026-11-26', start_time: '13:30', end_time: '15:30', duration_min: 120, room: 'Ruang P4.17' },
      { id: 'CLS09', course_code: 'PERPRO', course_name: 'Perancangan Produk', sks: 2, day: 'Jumat', date: '2026-11-27', start_time: '08:30', end_time: '10:30', duration_min: 120, room: 'Ruang P5.03' },
    ],
    studyPlan: [
      { _uid: 's01', session_id: 'S001', course_code: 'PERPRO', topic: 'Konsep Awal Produk', date: '2026-11-23', start_time: '07:00', end_time: '08:00', planned_min: 60, actual_min: 60, remaining_min: 0, status: 'completed', change: 'added', location: 'Rumah' },
      { _uid: 's02', session_id: 'S002', course_code: 'K3', topic: 'Tinjauan Regulasi Keselamatan', date: '2026-11-23', start_time: '11:00', end_time: '12:30', planned_min: 90, actual_min: 90, remaining_min: 0, status: 'completed', change: 'added', location: 'Kampus' },
      { _uid: 's03', session_id: 'S003', course_code: 'PMOI', topic: 'Teori Organisasi', date: '2026-11-23', start_time: '15:30', end_time: '17:00', planned_min: 90, actual_min: 90, remaining_min: 0, status: 'completed', change: 'added', location: 'Rumah' },
      {
        _uid: 's04',
        session_id: 'S004',
        course_code: 'K3',
        topic: 'Analisis Bahaya Kerja',
        date: '2026-11-24',
        start_time: '08:00',
        end_time: '10:00',
        planned_min: 120,
        actual_min: 75,
        remaining_min: 45,
        status: 'partial',
        change: 'added',
        location: 'Kampus',
        rescheduled_to: { session_id: 'S006', uid: 's06', date: '2026-11-25', start_time: '09:30', end_time: '10:15', duration_min: 45 },
      },
      {
        _uid: 's05',
        session_id: 'S005',
        course_code: 'PMOI',
        topic: 'Pendalaman Manajemen Proyek',
        date: '2026-11-24',
        start_time: '19:00',
        end_time: '20:30',
        planned_min: 90,
        actual_min: 0,
        remaining_min: 90,
        status: 'missed',
        change: 'added',
        location: 'Rumah',
        rescheduled_to: { session_id: 'S009', uid: 's09', date: '2026-11-26', start_time: '08:00', end_time: '09:30', duration_min: 90 },
      },
      { _uid: 's06', session_id: 'S006', course_code: 'K3', topic: 'Sesi Pengganti Analisis Bahaya Kerja', date: '2026-11-25', start_time: '09:30', end_time: '10:15', planned_min: 45, actual_min: 45, remaining_min: 0, status: 'completed', change: 'rescheduled', location: 'Kampus', origin_session_id: 'S004' },
      { _uid: 's07', session_id: 'S007', course_code: 'AGAI', topic: 'Desain Algoritma Lanjut', date: '2026-11-25', start_time: '14:00', end_time: '16:00', planned_min: 120, actual_min: 120, remaining_min: 0, status: 'completed', change: 'added', location: 'Kampus' },
      { _uid: 's08', session_id: 'S008', course_code: 'PPIC', topic: 'Tinjauan Aggregate Planning dan MPS', date: '2026-11-25', start_time: '17:00', end_time: '18:00', planned_min: 60, actual_min: 75, remaining_min: 0, status: 'extended', change: 'added', location: 'Rumah' },
      { _uid: 's09', session_id: 'S009', course_code: 'PMOI', topic: 'Sesi Pengganti Manajemen Proyek', date: '2026-11-26', start_time: '08:00', end_time: '09:30', planned_min: 90, actual_min: 90, remaining_min: 0, status: 'completed', change: 'rescheduled', location: 'Kampus', origin_session_id: 'S005' },
      {
        _uid: 's10',
        session_id: 'S010',
        course_code: 'PEMSIS',
        topic: 'Pemodelan Dinamika Sistem',
        date: '2026-11-26',
        start_time: '16:00',
        end_time: '17:00',
        planned_min: 60,
        actual_min: 50,
        remaining_min: 10,
        status: 'partial',
        change: 'added',
        location: 'Rumah',
        rescheduled_to: { session_id: 'S011', uid: 's11', date: '2026-11-26', start_time: '19:00', end_time: '19:10', duration_min: 10 },
      },
      { _uid: 's11', session_id: 'S011', course_code: 'PEMSIS', topic: 'Sesi Pengganti Dinamika Sistem', date: '2026-11-26', start_time: '19:00', end_time: '19:10', planned_min: 10, actual_min: 10, remaining_min: 0, status: 'completed', change: 'rescheduled', location: 'Rumah', origin_session_id: 'S010' },
      { _uid: 's12', session_id: 'S012', course_code: 'TECHNO', topic: 'Business Model Canvas', date: '2026-11-27', start_time: '11:00', end_time: '12:30', planned_min: 90, actual_min: 90, remaining_min: 0, status: 'completed', change: 'added', location: 'Kampus' },
      { _uid: 's13', session_id: 'S013', course_code: 'PSI', topic: 'Tinjauan Perancangan Sistem Industri', date: '2026-11-27', start_time: '14:00', end_time: '15:30', planned_min: 90, actual_min: 0, remaining_min: 90, status: 'pending', change: 'added', location: 'Rumah' },
    ],
    deadlines: [
      { id: 'DL01', course_code: 'AGAI', sks: 2, type: 'Tugas', title: 'Rekayasa dan Pembersihan Dataset', due_date: '2026-11-30', priority: 'high', completed: false },
      { id: 'DL02', course_code: 'PPIC', sks: 2, type: 'Ujian', title: 'UAS Production Planning & Inventory Control', due_date: '2026-12-07', priority: 'high', completed: false },
      { id: 'DL03', course_code: 'PEMSIS', sks: 2, type: 'Ujian', title: 'UAS Pemodelan Sistem', due_date: '2026-12-08', priority: 'medium', completed: false },
      { id: 'DL04', course_code: 'K3', sks: 4, type: 'Ujian', title: 'UAS K3 dan Analisis Bahaya', due_date: '2026-12-09', priority: 'high', completed: false },
      { id: 'DL05', course_code: 'AGAI', sks: 2, type: 'Ujian', title: 'Proyek Akhir dan UAS Agentic AI', due_date: '2026-12-10', priority: 'medium', completed: false },
      { id: 'DL06', course_code: 'PSI', sks: 2, type: 'Ujian', title: 'UAS Perancangan Sistem Industri', due_date: '2026-12-11', priority: 'medium', completed: false },
      { id: 'DL07', course_code: 'TECHNO', sks: 3, type: 'Tugas', title: 'Presentasi Akhir dan Business Model Canvas', due_date: '2026-12-12', priority: 'medium', completed: false },
      { id: 'DL08', course_code: 'PMOI', sks: 2, type: 'Ujian', title: 'UAS Teori Organisasi dan Manajemen', due_date: '2026-12-14', priority: 'low', completed: false },
      { id: 'DL09', course_code: 'PERPRO', sks: 2, type: 'Ujian', title: 'Presentasi Prototipe dan UAS', due_date: '2026-12-15', priority: 'low', completed: false },
    ],
    materials: [
      {
        id: 'MAT01',
        course_code: 'PPIC',
        filename: 'PPIC_Aggregate_Planning_MPS.pdf',
        format: 'PDF',
        sections: 24,
        location_ref: 'Halaman 3 sampai 8',
        content: 'Perencanaan Agregat dan Master Production Scheduling mengatur kapasitas produksi jangka menengah selama tiga hingga delapan belas bulan. Level Strategy menjaga jumlah tenaga kerja dan tingkat keluaran tetap konstan dengan memanfaatkan persediaan atau backorder. Chase Strategy menyesuaikan produksi mengikuti permintaan melalui lembur, subkontrak, atau penyesuaian staf. Penentuan ukuran lot memakai Lot for Lot, Economic Order Quantity, Fixed Order Period, Part Period Balancing, dan Silver Meal untuk menekan biaya pesan serta biaya simpan.',
      },
      {
        id: 'MAT02',
        course_code: 'AGAI',
        filename: 'Panduan_Kualitas_Validasi_Dataset.pdf',
        format: 'PDF',
        sections: 28,
        location_ref: 'Bagian 1 sampai 4',
        content: 'Penyusunan dataset yang andal mengutamakan kualitas dibandingkan sekadar jumlah. Enam dimensi kualitas data meliputi relevansi terhadap tugas aktif, kesesuaian aturan domain, konsistensi label dan status, ketepatan format tanggal dan jam 24 jam, keunikan tanpa duplikasi, serta kepatuhan privasi tanpa data pribadi sensitif.',
      },
      {
        id: 'MAT03',
        course_code: 'K3',
        filename: 'K3_Regulasi_dan_Analisis_Bahaya.pdf',
        format: 'PDF',
        sections: 22,
        location_ref: 'Halaman 6 sampai 14',
        content: 'Identifikasi bahaya, penilaian risiko, dan penentuan pengendalian menjadi fondasi sistem manajemen keselamatan kerja ISO 45001. Skor risiko diperoleh dari perkalian kemungkinan dan keparahan. Hirarki pengendalian bahaya berurutan dari eliminasi, substitusi, rekayasa teknik, pengendalian administratif, hingga alat pelindung diri.',
      },
      {
        id: 'MAT04',
        course_code: 'PEMSIS',
        filename: 'Pemodelan_Dinamika_Sistem.pdf',
        format: 'PDF',
        sections: 26,
        location_ref: 'Halaman 10 sampai 18',
        content: 'Pemodelan dinamika sistem menggambarkan hubungan timbal balik antar variabel melalui causal loop diagram yang terdiri atas reinforcing loop dan balancing loop. Penerapan kuantitatif menggunakan stock and flow diagram. Verifikasi memeriksa logika persamaan, validasi menguji kecocokan terhadap data historis.',
      },
    ],
    locations: [
      { id: 'LOC_HOME', label: 'Rumah', area: 'Surabaya, Zona Residensial', lat: -7.28, lng: 112.78 },
      { id: 'LOC_CAMPUS', label: 'Kampus', area: 'Universitas Kristen Petra, Surabaya', lat: -7.34, lng: 112.73 },
    ],
    calendar: {
      semesterName: 'Ganjil 2026/2027',
      startDate: '2026-09-01',
      endDate: '2026-12-20',
      utsRange: { start: '2026-10-19', end: '2026-10-30' },
      uasRange: { start: '2026-12-07', end: '2026-12-18' },
      holidays: [
        { date: '2026-11-28', label: 'Hari Tenang Kampus', kind: 'event' },
      ],
      notes: 'Contoh kalender akademik semester ganjil.',
    },
    documents: [],
  };
}

export function createEmptySemesterData(aliasId = 'STUDENT_001'): SemesterData {
  return {
    user: {
      user_id: aliasId,
      privacy_protected: true,
    },
    courses: [],
    schedule: [],
    studyPlan: [],
    deadlines: [],
    materials: [],
    locations: [
      { id: 'LOC_HOME', label: 'Rumah', area: 'Zona Residensial', lat: -7.28, lng: 112.78 },
      { id: 'LOC_CAMPUS', label: 'Kampus', area: 'Area Kampus Utama', lat: -7.34, lng: 112.73 },
    ],
    calendar: null,
    documents: [],
  };
}

export function createEmptyChatSession(title = 'Obrolan Baru'): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    messages: [],
    pending: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createSemesterProfile(
  name: string,
  startDate: string,
  weekStart: string,
  seedMode: 'sample' | 'empty' = 'sample',
  aliasId = 'STUDENT_001'
): SemesterProfile {
  const firstChat = createEmptyChatSession('Obrolan Perdana');
  return {
    id: `sem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    startDate,
    endDate: '2026-12-20',
    weekStart,
    today: seedMode === 'sample' ? '2026-11-24' : weekStart,
    data: seedMode === 'sample' ? createSampleSemesterData(aliasId) : createEmptySemesterData(aliasId),
    chatSessions: [firstChat],
    activeChatId: firstChat.id,
    memories: [],
    recallAcrossChats: true,
    learnedRules: [],
    enableFeedbackLearning: true,
    activeLocation: 'Kampus',
    llmVerdicts: {},
  };
}

export function createDemoUser(plan: 'free' | 'pro' = 'pro'): UserProfile {
  return {
    id: plan === 'pro' ? 'demo_user_pro' : 'demo_user_free',
    fullName: plan === 'pro' ? 'Nadia Kusuma' : 'Raka Pratama',
    email: plan === 'pro' ? 'mahasiswa@kampus.ac.id' : 'starter@kampus.ac.id',
    campus: plan === 'pro' ? 'Teknik Industri' : 'Sistem Informasi',
    aliasId: plan === 'pro' ? 'STUDENT_001' : 'STUDENT_002',
    plan,
    planExpiresAt: null,
    usage: {
      aiTokens: plan === 'pro' ? 18400 : 9600,
      inputTokens: plan === 'pro' ? 14200 : 7500,
      outputTokens: plan === 'pro' ? 4200 : 2100,
      aiChats: plan === 'pro' ? 3 : 4,
      imageScans: plan === 'pro' ? 1 : 0,
      materialQueries: plan === 'pro' ? 2 : 1,
      verifierRuns: 0,
    },
    preferredLocale: 'id',
    preferredTheme: 'light',
    authMode: 'demo',
    role: 'student',
  };
}

export const SAMPLE_RPS_TEXT = `RENCANA PEMBELAJARAN SEMESTER (RPS)
Program Studi: Teknik Industri
Semester: Ganjil 2026/2027

1. Kode MK: PPIC | Nama: Production Planning & Inventory Control | SKS: 2 | Dosen: Tim PPIC
Minggu 1: Forecasting & Demand Management
Minggu 2: Aggregate Planning (Level & Chase Strategy)
Minggu 3: Master Production Scheduling (MPS)
Minggu 4: Material Requirements Planning (MRP) & Lot Sizing
UAS: 2026-12-07

2. Kode MK: K3 | Nama: Keselamatan dan Kesehatan Kerja | SKS: 4 | Dosen: Tim K3
Minggu 1: Regulasi K3 dan ISO 45001
Minggu 2: Identifikasi Bahaya dan Penilaian Risiko (HIRADC)
Minggu 3: Hirarki Pengendalian Bahaya
UAS: 2026-12-09

3. Kode MK: PEMSIS | Nama: Pemodelan Sistem | SKS: 2 | Dosen: Tim Sistem
Minggu 1: Causal Loop Diagram
Minggu 2: Stock and Flow Diagram
Minggu 3: Verifikasi dan Validasi Simulasi
UAS: 2026-12-08`;

export const SAMPLE_CALENDAR_TEXT = `KALENDER AKADEMIK SEMESTER GANJIL 2026/2027
Mulai Perkuliahan: 2026-09-01
Akhir Perkuliahan: 2026-12-20
Ujian Tengah Semester (UTS): 2026-10-19 sampai 2026-10-30
Ujian Akhir Semester (UAS): 2026-12-07 sampai 2026-12-18
Hari Libur & Kegiatan:
- 2026-11-28: Hari Tenang Kampus (libur kuliah)
- 2026-12-25: Libur Nasional Hari Natal
Batas Akhir Pengumpulan Proyek Akhir: 2026-12-04`;

export const SAMPLE_SCHEDULE_TEXT = `Senin PPIC 08:00 sampai 11:00 di Ruang P5.03A, lalu PEMSIS jam 13:00-15:00 ruang P5.03A.
Selasa K3 jam 10:30 sampai 13:30 ruang P5.03A, sore Agentic AI (AGAI) 15:00-17:00 Online.
Rabu PSI 07:30-09:30 ruang P7.07, Technopreneurship (TECHNO) 10:30-13:30 ruang P5.04.
Kamis PMOI 10:30-13:30 ruang P2.04, K3 Sesi 2 13:30-15:30 ruang P4.17.
Jumat PERPRO 08:30-10:30 ruang P5.03.`;
