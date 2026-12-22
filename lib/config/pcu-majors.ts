export interface MajorOption {
  id: string;
  name: string;
  faculty: string;
  degree_level: string;
}

export const PCU_MAJORS_FALLBACK: MajorOption[] = [
  // FTSP
  { id: 'ftsp-1', name: 'Teknik Sipil', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S1' },
  { id: 'ftsp-2', name: 'Arsitektur', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S1' },
  { id: 'ftsp-3', name: 'Arsitektur Perumahan dan Real Estate', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S1' },
  { id: 'ftsp-4', name: 'Magister Teknik Sipil', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S2' },
  { id: 'ftsp-5', name: 'Magister Arsitektur', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S2' },
  { id: 'ftsp-6', name: 'Doktor Teknik Sipil', faculty: 'Fakultas Teknik Sipil dan Perencanaan (FTSP)', degree_level: 'S3' },

  // FTI
  { id: 'fti-1', name: 'Teknik Industri', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-2', name: 'Teknik Elektro', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-3', name: 'Internet of Things (IoT)', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-4', name: 'Teknik Mesin dan Desain Berkelanjutan', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-5', name: 'Otomotif', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-6', name: 'Global Logistics and Supply Chain', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-7', name: 'International Business Engineering (INTL)', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-8', name: 'Informatika', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-9', name: 'Sistem Informasi Bisnis', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-10', name: 'Sains Data dan Analitika', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-11', name: 'Teknologi Pangan', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-12', name: 'Kecerdasan Buatan (AI)', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S1' },
  { id: 'fti-13', name: 'Magister Teknik Industri', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'S2' },
  { id: 'fti-14', name: 'Pendidikan Profesi Insinyur (PPI)', faculty: 'Fakultas Teknologi Industri (FTI)', degree_level: 'Profesi' },

  // SBM
  { id: 'sbm-1', name: 'Manajemen Bisnis', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-2', name: 'Keuangan dan Investasi', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-3', name: 'Branding dan Digital Marketing', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-4', name: 'Bisnis Pariwisata (Creative Tourism)', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-5', name: 'Manajemen Perhotelan', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-6', name: 'Manajemen Bisnis Kuliner', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-7', name: 'Akuntansi Bisnis', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-8', name: 'Akuntansi Perpajakan', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-9', name: 'Manajemen Bisnis Ritel', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-10', name: 'Transformasi Bisnis Digital', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-11', name: 'Perdagangan dan Keuangan Internasional', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-12', name: 'International Business Management (INTL)', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-13', name: 'International Business Accounting (INTL)', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-14', name: 'International Digital Accounting and Fraud (INTL)', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-15', name: 'Hukum Bisnis', faculty: 'School of Business and Management (SBM)', degree_level: 'S1' },
  { id: 'sbm-16', name: 'Magister Manajemen', faculty: 'School of Business and Management (SBM)', degree_level: 'S2' },
  { id: 'sbm-17', name: 'Doktor Ilmu Manajemen / Leadership and Management', faculty: 'School of Business and Management (SBM)', degree_level: 'S3' },

  // FHIK
  { id: 'fhik-1', name: 'Desain Komunikasi Visual (DKV)', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-2', name: 'Desain Interior', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-3', name: 'Desain Tekstil dan Fashion', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-4', name: 'Ilmu Komunikasi / Komunikasi Strategis', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-5', name: 'Media Interaktif dan Imagineering', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-6', name: 'International Program in Digital Media (INTL)', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-7', name: 'English for Business', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-8', name: 'English for Creative Industry', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-9', name: 'Sastra Tionghoa', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S1' },
  { id: 'fhik-10', name: 'Magister Desain', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S2' },
  { id: 'fhik-11', name: 'Magister Sastra', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S2' },
  { id: 'fhik-12', name: 'Magister Penulisan Kreatif', faculty: 'Fakultas Humaniora dan Industri Kreatif (FHIK)', degree_level: 'S2' },

  // FKIP
  { id: 'fkip-1', name: 'Pendidikan Guru Sekolah Dasar (PGSD)', faculty: 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', degree_level: 'S1' },
  { id: 'fkip-2', name: 'Pendidikan Guru PAUD', faculty: 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', degree_level: 'S1' },
  { id: 'fkip-3', name: 'International Teacher Education Program (INTL)', faculty: 'Fakultas Keguruan dan Ilmu Pendidikan (FKIP)', degree_level: 'S1' },

  // FK & FKG
  { id: 'fk-1', name: 'Sarjana Kedokteran', faculty: 'Fakultas Kedokteran (FK)', degree_level: 'S1' },
  { id: 'fk-2', name: 'Pendidikan Profesi Dokter', faculty: 'Fakultas Kedokteran (FK)', degree_level: 'Profesi' },
  { id: 'fkg-1', name: 'Sarjana Kedokteran Gigi', faculty: 'Fakultas Kedokteran Gigi (FKG)', degree_level: 'S1' },
  { id: 'fkg-2', name: 'Pendidikan Profesi Dokter Gigi', faculty: 'Fakultas Kedokteran Gigi (FKG)', degree_level: 'Profesi' },

  // PBS
  { id: 'pbs-1', name: 'Global Entrepreneurship and Innovation', faculty: 'Petra Business School (PBS)', degree_level: 'Terapan' },
  { id: 'pbs-2', name: 'Applied Finance', faculty: 'Petra Business School (PBS)', degree_level: 'Terapan' },
];
