import React, { Suspense, useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, Sparkles, Trash2 } from 'lucide-react';
import { InteractiveMindmap } from '@/components/InteractiveMindmap';
import { MathText } from '@/components/MathText';
import type { MindmapNode } from '@/types';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

const LazyScratchpad = React.lazy(() => import('@/components/ScratchpadCanvas'));

const CHEM_PERIODIC_QUIZ: QuickQuizQuestion[] = [
  {
    id: 'chem-periodic-q1',
    question: 'Trong một nguyên tử trung hòa điện, số hiệu nguyên tử $Z$ luôn bằng đại lượng nào?',
    options: [
      'Số nơtron trong hạt nhân',
      'Số proton và bằng số electron',
      'Nguyên tử khối trung bình',
      'Số lớp electron ngoài cùng',
    ],
    answerIndex: 1,
    explanation: 'Số hiệu nguyên tử $Z$ xác định số proton trong hạt nhân, và ở nguyên tử trung hòa điện thì $Z = p = e$.',
  },
  {
    id: 'chem-periodic-q2',
    question: 'Hiệu độ âm điện $\\Delta\\chi$ giữa hai nguyên tử thỏa mãn điều kiện nào thường hình thành liên kết ion?',
    options: ['$\\Delta\\chi = 0$', '$0 < \\Delta\\chi < 0.4$', '$0.4 \\le \\Delta\\chi < 1.7$', '$\\Delta\\chi \\ge 1.7$'],
    answerIndex: 3,
    explanation: 'Theo thang Pauling, khi $\\Delta\\chi \\ge 1.7$ (ví dụ giữa kim loại kiềm và halogen như $\\text{NaCl}$), liên kết có bản chất ion.',
  },
  {
    id: 'chem-periodic-q3',
    question: 'Các nguyên tố nhóm VIIIA (He, Ne, Ar, Kr, Xe...) có đặc điểm cấu hình electron lớp ngoài cùng nào?',
    options: [
      'Có 1 electron hóa trị rất hoạt động',
      'Có 7 electron lớp ngoài cùng',
      'Đạt cấu hình bền vững (bão hòa $ns^2np^6$, riêng He là $1s^2$)',
      'Đều là kim loại chuyển tiếp',
    ],
    answerIndex: 2,
    explanation: 'Khí hiếm nhóm VIIIA có lớp vỏ electron ngoài cùng bão hòa nên trơ về mặt hóa học ở điều kiện thường.',
  },
];

type ElementCategory =
  | 'alkali'
  | 'alkaline'
  | 'transition'
  | 'post_transition'
  | 'metalloid'
  | 'nonmetal'
  | 'halogen'
  | 'noble'
  | 'lanthanide'
  | 'actinide';

interface ElementInfo {
  z: number;
  sym: string;
  name: string;
  mass: string;
  period: number;
  group: number;
  category: ElementCategory;
  config: string;
  en: string;
  ox: string;
}

type RawTuple = [number, string, string, string, number, number, ElementCategory, string, string, string];

const RAW_ELEMENTS: RawTuple[] = [
  [1, 'H', 'Hiđro', '1.008', 1, 1, 'nonmetal', '1s¹', '2.20', '-1, +1'],
  [2, 'He', 'Heli', '4.003', 1, 18, 'noble', '1s²', '—', '0'],
  [3, 'Li', 'Liti', '6.941', 2, 1, 'alkali', '[He] 2s¹', '0.98', '+1'],
  [4, 'Be', 'Beri', '9.012', 2, 2, 'alkaline', '[He] 2s²', '1.57', '+2'],
  [5, 'B', 'Bo', '10.81', 2, 13, 'metalloid', '[He] 2s²2p¹', '2.04', '+3'],
  [6, 'C', 'Cacbon', '12.01', 2, 14, 'nonmetal', '[He] 2s²2p²', '2.55', '-4, +2, +4'],
  [7, 'N', 'Nitơ', '14.01', 2, 15, 'nonmetal', '[He] 2s²2p³', '3.04', '-3..+5'],
  [8, 'O', 'Oxi', '16.00', 2, 16, 'nonmetal', '[He] 2s²2p⁴', '3.44', '-2, -1'],
  [9, 'F', 'Flo', '19.00', 2, 17, 'halogen', '[He] 2s²2p⁵', '3.98', '-1'],
  [10, 'Ne', 'Neon', '20.18', 2, 18, 'noble', '[He] 2s²2p⁶', '—', '0'],
  [11, 'Na', 'Natri', '22.99', 3, 1, 'alkali', '[Ne] 3s¹', '0.93', '+1'],
  [12, 'Mg', 'Magie', '24.31', 3, 2, 'alkaline', '[Ne] 3s²', '1.31', '+2'],
  [13, 'Al', 'Nhôm', '26.98', 3, 13, 'post_transition', '[Ne] 3s²3p¹', '1.61', '+3'],
  [14, 'Si', 'Silic', '28.09', 3, 14, 'metalloid', '[Ne] 3s²3p²', '1.90', '-4, +4'],
  [15, 'P', 'Photpho', '30.97', 3, 15, 'nonmetal', '[Ne] 3s²3p³', '2.19', '-3, +3, +5'],
  [16, 'S', 'Lưu huỳnh', '32.07', 3, 16, 'nonmetal', '[Ne] 3s²3p⁴', '2.58', '-2, +4, +6'],
  [17, 'Cl', 'Clo', '35.45', 3, 17, 'halogen', '[Ne] 3s²3p⁵', '3.16', '-1, +1, +5, +7'],
  [18, 'Ar', 'Argon', '39.95', 3, 18, 'noble', '[Ne] 3s²3p⁶', '—', '0'],
  [19, 'K', 'Kali', '39.10', 4, 1, 'alkali', '[Ar] 4s¹', '0.82', '+1'],
  [20, 'Ca', 'Canxi', '40.08', 4, 2, 'alkaline', '[Ar] 4s²', '1.00', '+2'],
  [21, 'Sc', 'Scandi', '44.96', 4, 3, 'transition', '[Ar] 3d¹4s²', '1.36', '+3'],
  [22, 'Ti', 'Titan', '47.87', 4, 4, 'transition', '[Ar] 3d²4s²', '1.54', '+2, +3, +4'],
  [23, 'V', 'Vanadi', '50.94', 4, 5, 'transition', '[Ar] 3d³4s²', '1.63', '+2..+5'],
  [24, 'Cr', 'Crom', '52.00', 4, 6, 'transition', '[Ar] 3d⁵4s¹', '1.66', '+2, +3, +6'],
  [25, 'Mn', 'Mangan', '54.94', 4, 7, 'transition', '[Ar] 3d⁵4s²', '1.55', '+2, +4, +7'],
  [26, 'Fe', 'Sắt', '55.85', 4, 8, 'transition', '[Ar] 3d⁶4s²', '1.83', '+2, +3'],
  [27, 'Co', 'Coban', '58.93', 4, 9, 'transition', '[Ar] 3d⁷4s²', '1.88', '+2, +3'],
  [28, 'Ni', 'Niken', '58.69', 4, 10, 'transition', '[Ar] 3d⁸4s²', '1.91', '+2, +3'],
  [29, 'Cu', 'Đồng', '63.55', 4, 11, 'transition', '[Ar] 3d¹⁰4s¹', '1.90', '+1, +2'],
  [30, 'Zn', 'Kẽm', '65.38', 4, 12, 'transition', '[Ar] 3d¹⁰4s²', '1.65', '+2'],
  [31, 'Ga', 'Gali', '69.72', 4, 13, 'post_transition', '[Ar] 3d¹⁰4s²4p¹', '1.81', '+3'],
  [32, 'Ge', 'Gecmani', '72.63', 4, 14, 'metalloid', '[Ar] 3d¹⁰4s²4p²', '2.01', '+2, +4'],
  [33, 'As', 'Asen', '74.92', 4, 15, 'metalloid', '[Ar] 3d¹⁰4s²4p³', '2.18', '-3, +3, +5'],
  [34, 'Se', 'Selen', '78.97', 4, 16, 'nonmetal', '[Ar] 3d¹⁰4s²4p⁴', '2.55', '-2, +4, +6'],
  [35, 'Br', 'Brom', '79.90', 4, 17, 'halogen', '[Ar] 3d¹⁰4s²4p⁵', '2.96', '-1, +1, +5'],
  [36, 'Kr', 'Kripton', '83.80', 4, 18, 'noble', '[Ar] 3d¹⁰4s²4p⁶', '3.00', '0, +2'],
  [37, 'Rb', 'Rubiđi', '85.47', 5, 1, 'alkali', '[Kr] 5s¹', '0.82', '+1'],
  [38, 'Sr', 'Stronti', '87.62', 5, 2, 'alkaline', '[Kr] 5s²', '0.95', '+2'],
  [39, 'Y', 'Ytri', '88.91', 5, 3, 'transition', '[Kr] 4d¹5s²', '1.22', '+3'],
  [40, 'Zr', 'Ziriconi', '91.22', 5, 4, 'transition', '[Kr] 4d²5s²', '1.33', '+4'],
  [41, 'Nb', 'Niobi', '92.91', 5, 5, 'transition', '[Kr] 4d⁴5s¹', '1.60', '+3, +5'],
  [42, 'Mo', 'Molipđen', '95.95', 5, 6, 'transition', '[Kr] 4d⁵5s¹', '2.16', '+4, +6'],
  [43, 'Tc', 'Tecneti', '(98)', 5, 7, 'transition', '[Kr] 4d⁵5s²', '1.90', '+4, +7'],
  [44, 'Ru', 'Ruteni', '101.1', 5, 8, 'transition', '[Kr] 4d⁷5s¹', '2.20', '+3, +4'],
  [45, 'Rh', 'Rođi', '102.9', 5, 9, 'transition', '[Kr] 4d⁸5s¹', '2.28', '+3'],
  [46, 'Pd', 'Palađi', '106.4', 5, 10, 'transition', '[Kr] 4d¹⁰', '2.20', '+2, +4'],
  [47, 'Ag', 'Bạc', '107.9', 5, 11, 'transition', '[Kr] 4d¹⁰5s¹', '1.93', '+1'],
  [48, 'Cd', 'Cađimi', '112.4', 5, 12, 'transition', '[Kr] 4d¹⁰5s²', '1.69', '+2'],
  [49, 'In', 'Inđi', '114.8', 5, 13, 'post_transition', '[Kr] 4d¹⁰5s²5p¹', '1.78', '+3'],
  [50, 'Sn', 'Thiếc', '118.7', 5, 14, 'post_transition', '[Kr] 4d¹⁰5s²5p²', '1.96', '+2, +4'],
  [51, 'Sb', 'Antimon', '121.8', 5, 15, 'metalloid', '[Kr] 4d¹⁰5s²5p³', '2.05', '-3, +3, +5'],
  [52, 'Te', 'Telu', '127.6', 5, 16, 'metalloid', '[Kr] 4d¹⁰5s²5p⁴', '2.10', '-2, +4, +6'],
  [53, 'I', 'Iot', '126.9', 5, 17, 'halogen', '[Kr] 4d¹⁰5s²5p⁵', '2.66', '-1, +5, +7'],
  [54, 'Xe', 'Xenon', '131.3', 5, 18, 'noble', '[Kr] 4d¹⁰5s²5p⁶', '2.60', '0, +2, +4, +6'],
  [55, 'Cs', 'Xesi', '132.9', 6, 1, 'alkali', '[Xe] 6s¹', '0.79', '+1'],
  [56, 'Ba', 'Bari', '137.3', 6, 2, 'alkaline', '[Xe] 6s²', '0.89', '+2'],
  [57, 'La', 'Lantan', '138.9', 6, 3, 'lanthanide', '[Xe] 5d¹6s²', '1.10', '+3'],
  [58, 'Ce', 'Xeri', '140.1', 6, 3, 'lanthanide', '[Xe] 4f¹5d¹6s²', '1.12', '+3, +4'],
  [59, 'Pr', 'Prazeođim', '140.9', 6, 3, 'lanthanide', '[Xe] 4f³6s²', '1.13', '+3'],
  [60, 'Nd', 'Neođim', '144.2', 6, 3, 'lanthanide', '[Xe] 4f⁴6s²', '1.14', '+3'],
  [61, 'Pm', 'Prometi', '(145)', 6, 3, 'lanthanide', '[Xe] 4f⁵6s²', '1.13', '+3'],
  [62, 'Sm', 'Samari', '150.4', 6, 3, 'lanthanide', '[Xe] 4f⁶6s²', '1.17', '+2, +3'],
  [63, 'Eu', 'Europi', '152.0', 6, 3, 'lanthanide', '[Xe] 4f⁷6s²', '1.20', '+2, +3'],
  [64, 'Gd', 'Gađolini', '157.3', 6, 3, 'lanthanide', '[Xe] 4f⁷5d¹6s²', '1.20', '+3'],
  [65, 'Tb', 'Tebi', '158.9', 6, 3, 'lanthanide', '[Xe] 4f⁹6s²', '1.20', '+3'],
  [66, 'Dy', 'Điprozi', '162.5', 6, 3, 'lanthanide', '[Xe] 4f¹⁰6s²', '1.22', '+3'],
  [67, 'Ho', 'Honmi', '164.9', 6, 3, 'lanthanide', '[Xe] 4f¹¹6s²', '1.23', '+3'],
  [68, 'Er', 'Ebi', '167.3', 6, 3, 'lanthanide', '[Xe] 4f¹²6s²', '1.24', '+3'],
  [69, 'Tm', 'Tuli', '168.9', 6, 3, 'lanthanide', '[Xe] 4f¹³6s²', '1.25', '+3'],
  [70, 'Yb', 'Ytecbi', '173.0', 6, 3, 'lanthanide', '[Xe] 4f¹⁴6s²', '1.10', '+2, +3'],
  [71, 'Lu', 'Luteti', '175.0', 6, 3, 'lanthanide', '[Xe] 4f¹⁴5d¹6s²', '1.27', '+3'],
  [72, 'Hf', 'Hafini', '178.5', 6, 4, 'transition', '[Xe] 4f¹⁴5d²6s²', '1.30', '+4'],
  [73, 'Ta', 'Tantan', '180.9', 6, 5, 'transition', '[Xe] 4f¹⁴5d³6s²', '1.50', '+5'],
  [74, 'W', 'Vonfram', '183.8', 6, 6, 'transition', '[Xe] 4f¹⁴5d⁴6s²', '2.36', '+4, +6'],
  [75, 'Re', 'Reni', '186.2', 6, 7, 'transition', '[Xe] 4f¹⁴5d⁵6s²', '1.90', '+4, +7'],
  [76, 'Os', 'Osimi', '190.2', 6, 8, 'transition', '[Xe] 4f¹⁴5d⁶6s²', '2.20', '+4, +8'],
  [77, 'Ir', 'Iriđi', '192.2', 6, 9, 'transition', '[Xe] 4f¹⁴5d⁷6s²', '2.20', '+3, +4'],
  [78, 'Pt', 'Platin', '195.1', 6, 10, 'transition', '[Xe] 4f¹⁴5d⁹6s¹', '2.28', '+2, +4'],
  [79, 'Au', 'Vàng', '197.0', 6, 11, 'transition', '[Xe] 4f¹⁴5d¹⁰6s¹', '2.54', '+1, +3'],
  [80, 'Hg', 'Thủy ngân', '200.6', 6, 12, 'transition', '[Xe] 4f¹⁴5d¹⁰6s²', '2.00', '+1, +2'],
  [81, 'Tl', 'Tali', '204.4', 6, 13, 'post_transition', '[Xe] 4f¹⁴5d¹⁰6s²6p¹', '1.62', '+1, +3'],
  [82, 'Pb', 'Chì', '207.2', 6, 14, 'post_transition', '[Xe] 4f¹⁴5d¹⁰6s²6p²', '2.33', '+2, +4'],
  [83, 'Bi', 'Bitmut', '209.0', 6, 15, 'post_transition', '[Xe] 4f¹⁴5d¹⁰6s²6p³', '2.02', '+3, +5'],
  [84, 'Po', 'Poloni', '(209)', 6, 16, 'metalloid', '[Xe] 4f¹⁴5d¹⁰6s²6p⁴', '2.00', '+2, +4'],
  [85, 'At', 'Atatin', '(210)', 6, 17, 'halogen', '[Xe] 4f¹⁴5d¹⁰6s²6p⁵', '2.20', '-1, +1'],
  [86, 'Rn', 'Rađon', '(222)', 6, 18, 'noble', '[Xe] 4f¹⁴5d¹⁰6s²6p⁶', '—', '0'],
  [87, 'Fr', 'Franxi', '(223)', 7, 1, 'alkali', '[Rn] 7s¹', '0.70', '+1'],
  [88, 'Ra', 'Rađi', '(226)', 7, 2, 'alkaline', '[Rn] 7s²', '0.90', '+2'],
  [89, 'Ac', 'Actini', '(227)', 7, 3, 'actinide', '[Rn] 6d¹7s²', '1.10', '+3'],
  [90, 'Th', 'Thori', '232.0', 7, 3, 'actinide', '[Rn] 6d²7s²', '1.30', '+4'],
  [91, 'Pa', 'Protactini', '231.0', 7, 3, 'actinide', '[Rn] 5f²6d¹7s²', '1.50', '+4, +5'],
  [92, 'U', 'Urani', '238.0', 7, 3, 'actinide', '[Rn] 5f³6d¹7s²', '1.38', '+4, +6'],
  [93, 'Np', 'Neptuni', '(237)', 7, 3, 'actinide', '[Rn] 5f⁴6d¹7s²', '1.36', '+3..+6'],
  [94, 'Pu', 'Plutoni', '(244)', 7, 3, 'actinide', '[Rn] 5f⁶7s²', '1.28', '+3..+6'],
  [95, 'Am', 'Amerixi', '(243)', 7, 3, 'actinide', '[Rn] 5f⁷7s²', '1.30', '+3'],
  [96, 'Cm', 'Curi', '(247)', 7, 3, 'actinide', '[Rn] 5f⁷6d¹7s²', '1.30', '+3'],
  [97, 'Bk', 'Beckeli', '(247)', 7, 3, 'actinide', '[Rn] 5f⁹7s²', '1.30', '+3, +4'],
  [98, 'Cf', 'Califoni', '(251)', 7, 3, 'actinide', '[Rn] 5f¹⁰7s²', '1.30', '+3'],
  [99, 'Es', 'Ensteni', '(252)', 7, 3, 'actinide', '[Rn] 5f¹¹7s²', '1.30', '+3'],
  [100, 'Fm', 'Fecmi', '(257)', 7, 3, 'actinide', '[Rn] 5f¹²7s²', '1.30', '+3'],
  [101, 'Md', 'Menđelevi', '(258)', 7, 3, 'actinide', '[Rn] 5f¹³7s²', '1.30', '+2, +3'],
  [102, 'No', 'Nobeli', '(259)', 7, 3, 'actinide', '[Rn] 5f¹⁴7s²', '1.30', '+2, +3'],
  [103, 'Lr', 'Lorenxi', '(266)', 7, 3, 'actinide', '[Rn] 5f¹⁴7s²7p¹', '1.30', '+3'],
  [104, 'Rf', 'Rơdơfođi', '(267)', 7, 4, 'transition', '[Rn] 5f¹⁴6d²7s²', '—', '+4'],
  [105, 'Db', 'Đupni', '(268)', 7, 5, 'transition', '[Rn] 5f¹⁴6d³7s²', '—', '+5'],
  [106, 'Sg', 'Siboogi', '(269)', 7, 6, 'transition', '[Rn] 5f¹⁴6d⁴7s²', '—', '+6'],
  [107, 'Bh', 'Bori', '(270)', 7, 7, 'transition', '[Rn] 5f¹⁴6d⁵7s²', '—', '+7'],
  [108, 'Hs', 'Hassi', '(277)', 7, 8, 'transition', '[Rn] 5f¹⁴6d⁶7s²', '—', '+8'],
  [109, 'Mt', 'Meitneri', '(278)', 7, 9, 'transition', '[Rn] 5f¹⁴6d⁷7s²', '—', '+3'],
  [110, 'Ds', 'Đamstatđi', '(281)', 7, 10, 'transition', '[Rn] 5f¹⁴6d⁸7s²', '—', '+2'],
  [111, 'Rg', 'Rơngheni', '(282)', 7, 11, 'transition', '[Rn] 5f¹⁴6d⁹7s²', '—', '+3'],
  [112, 'Cn', 'Copernixi', '(285)', 7, 12, 'transition', '[Rn] 5f¹⁴6d¹⁰7s²', '—', '+2'],
  [113, 'Nh', 'Nihoni', '(286)', 7, 13, 'post_transition', '[Rn] 5f¹⁴6d¹⁰7s²7p¹', '—', '+1'],
  [114, 'Fl', 'Flerovi', '(289)', 7, 14, 'post_transition', '[Rn] 5f¹⁴6d¹⁰7s²7p²', '—', '+2'],
  [115, 'Mc', 'Moscovi', '(290)', 7, 15, 'post_transition', '[Rn] 5f¹⁴6d¹⁰7s²7p³', '—', '+1, +3'],
  [116, 'Lv', 'Livermori', '(293)', 7, 16, 'post_transition', '[Rn] 5f¹⁴6d¹⁰7s²7p⁴', '—', '+2'],
  [117, 'Ts', 'Tennessine', '(294)', 7, 17, 'halogen', '[Rn] 5f¹⁴6d¹⁰7s²7p⁵', '—', '-1'],
  [118, 'Og', 'Oganesson', '(294)', 7, 18, 'noble', '[Rn] 5f¹⁴6d¹⁰7s²7p⁶', '—', '0'],
];

const ELEMENTS: ElementInfo[] = RAW_ELEMENTS.map(([z, sym, name, mass, period, group, category, config, en, ox]) => ({
  z,
  sym,
  name,
  mass,
  period,
  group,
  category,
  config,
  en,
  ox,
}));

const CATEGORY_META: Record<ElementCategory, { label: string; cls: string }> = {
  alkali: {
    label: 'Kim loại kiềm',
    cls: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/45 dark:text-rose-200',
  },
  alkaline: {
    label: 'Kiềm thổ',
    cls: 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/45 dark:text-orange-200',
  },
  transition: {
    label: 'Kim loại chuyển tiếp',
    cls: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/45 dark:text-sky-200',
  },
  post_transition: {
    label: 'Kim loại sau CT',
    cls: 'border-cyan-300 bg-cyan-50 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/45 dark:text-cyan-200',
  },
  metalloid: {
    label: 'Á kim',
    cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/45 dark:text-amber-200',
  },
  nonmetal: {
    label: 'Phi kim',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-200',
  },
  halogen: {
    label: 'Halogen',
    cls: 'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/45 dark:text-teal-200',
  },
  noble: {
    label: 'Khí hiếm',
    cls: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/45 dark:text-violet-200',
  },
  lanthanide: {
    label: 'Họ Lantan',
    cls: 'border-pink-300 bg-pink-50 text-pink-900 dark:border-pink-800 dark:bg-pink-950/45 dark:text-pink-200',
  },
  actinide: {
    label: 'Họ Actini',
    cls: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900 dark:border-fuchsia-800 dark:bg-fuchsia-950/45 dark:text-fuchsia-200',
  },
};

const DEFAULT_MINDMAP: MindmapNode = {
  id: 'chem_root',
  label: 'Phản ứng Hóa học & Liên kết',
  summary: 'Hệ thống hóa các loại liên kết hóa học và phân loại phản ứng trọng tâm.',
  color_group: 'root',
  children: [
    {
      id: 'b1',
      label: 'Liên kết hóa học',
      color_group: 'emerald',
      summary: 'Các nguyên tử liên kết để đạt cấu hình electron bền vững của khí hiếm.',
      children: [
        { id: 'b1_1', label: 'Liên kết Ion', summary: 'Hình thành do lực hút tĩnh điện giữa cation và anion (Δχ ≥ 1,7).', children: [] },
        { id: 'b1_2', label: 'Liên kết Cộng hóa trị', summary: 'Dùng chung cặp electron giữa hai nguyên tử phi kim.', children: [] },
        { id: 'b1_3', label: 'Liên kết Hiđro', summary: 'Tương tác yếu giữa nguyên tử H linh động với F, O, N.', children: [] },
      ],
    },
    {
      id: 'b2',
      label: 'Tốc độ & Cân bằng',
      color_group: 'sky',
      summary: 'Các yếu tố ảnh hưởng đến tốc độ phản ứng và nguyên lý chuyển dịch cân bằng Le Chatelier.',
      children: [
        { id: 'b2_1', label: 'Nồng độ & Áp suất', summary: 'Tăng nồng độ hoặc áp suất chất khí làm tăng tần suất va chạm hiệu quả.', children: [] },
        { id: 'b2_2', label: 'Nhiệt độ & Xúc tác', summary: 'Xúc tác làm giảm năng lượng hoạt hóa mà không bị tiêu hao.', children: [] },
      ],
    },
    {
      id: 'b3',
      label: 'Oxi hóa – Khử',
      color_group: 'amber',
      summary: 'Chất khử cho electron (số oxi hóa tăng), chất oxi hóa nhận electron (số oxi hóa giảm).',
      children: [
        { id: 'b3_1', label: 'Cân bằng thăng bằng e', summary: 'Tổng số electron nhường luôn bằng tổng số electron nhận.', children: [] },
      ],
    },
  ],
};

function normalizeVi(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export default function ChemistryPeriodicLab() {
  const [tab, setTab] = useState<'table' | 'mindmap' | 'scratch'>('table');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ElementCategory>('all');
  const [periodFilter, setPeriodFilter] = useState<number>(0);
  const [selected, setSelected] = useState<ElementInfo>(ELEMENTS[5]); // Carbon

  const [mindmap, setMindmap] = useState<MindmapNode>(DEFAULT_MINDMAP);
  const [newBranchLabel, setNewBranchLabel] = useState('');
  const [newBranchSummary, setNewBranchSummary] = useState('');
  const [targetParentId, setTargetParentId] = useState<string>('chem_root');

  const filtered = useMemo(() => {
    const q = normalizeVi(search.trim());
    return ELEMENTS.filter((el) => {
      if (catFilter !== 'all' && el.category !== catFilter) return false;
      if (periodFilter > 0 && el.period !== periodFilter) return false;
      if (!q) return true;
      return (
        String(el.z) === q ||
        el.sym.toLowerCase().includes(q) ||
        normalizeVi(el.name).includes(q) ||
        normalizeVi(CATEGORY_META[el.category].label).includes(q)
      );
    });
  }, [search, catFilter, periodFilter]);

  const flatNodes = useMemo(() => {
    const acc: Array<{ id: string; label: string }> = [];
    const walk = (n: MindmapNode, prefix = '') => {
      acc.push({ id: n.id, label: `${prefix}${n.label}` });
      for (const c of n.children || []) walk(c, `${prefix}— `);
    };
    walk(mindmap);
    return acc;
  }, [mindmap]);

  const addMindmapChild = () => {
    if (!newBranchLabel.trim()) return;
    const child: MindmapNode = {
      id: `n_${Date.now()}`,
      label: newBranchLabel.trim(),
      summary: newBranchSummary.trim() || undefined,
      children: [],
    };
    const insert = (node: MindmapNode): MindmapNode => {
      if (node.id === targetParentId) {
        return { ...node, children: [...node.children, child] };
      }
      return { ...node, children: node.children.map(insert) };
    };
    setMindmap((prev) => insert(prev));
    setNewBranchLabel('');
    setNewBranchSummary('');
  };

  const removeMindmapNode = (id: string) => {
    if (id === mindmap.id) return;
    const strip = (node: MindmapNode): MindmapNode => ({
      ...node,
      children: node.children.filter((c) => c.id !== id).map(strip),
    });
    setMindmap((prev) => strip(prev));
    if (targetParentId === id) setTargetParentId(mindmap.id);
  };

  const handleReset = () => {
    if (tab === 'table') {
      setSearch('');
      setCatFilter('all');
      setPeriodFilter(0);
      setSelected(ELEMENTS[5]); // Carbon
    } else if (tab === 'mindmap') {
      setMindmap(DEFAULT_MINDMAP);
      setNewBranchLabel('');
      setNewBranchSummary('');
      setTargetParentId('chem_root');
    }
  };

  const parsedMass = Number.parseFloat(selected.mass.replace(/[()]/g, ''));
  const approxNeutrons = Number.isFinite(parsedMass) ? Math.max(0, Math.round(parsedMass) - selected.z) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-fit flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('table')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              tab === 'table' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Bảng tuần hoàn 118 nguyên tố
          </button>
          <button
            type="button"
            onClick={() => setTab('mindmap')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              tab === 'mindmap' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Sơ đồ tư duy tương tác
          </button>
          <button
            type="button"
            onClick={() => setTab('scratch')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              tab === 'scratch' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Bảng nháp vẽ tay
          </button>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
          title="Đặt lại bộ lọc & sơ đồ mặc định"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
        </button>
      </div>

      {tab === 'table' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent-500" /> Tra cứu nhanh:
            </span>
            {(
              [
                ['Kim loại kiềm (IA)', () => { setCatFilter('alkali'); setPeriodFilter(0); setSearch(''); setSelected(ELEMENTS[10]); }],
                ['Halogen (VIIA)', () => { setCatFilter('halogen'); setPeriodFilter(0); setSearch(''); setSelected(ELEMENTS[16]); }],
                ['Khí hiếm (VIIIA)', () => { setCatFilter('noble'); setPeriodFilter(0); setSearch(''); setSelected(ELEMENTS[9]); }],
                ['Chu kỳ 3', () => { setCatFilter('all'); setPeriodFilter(3); setSearch(''); setSelected(ELEMENTS[10]); }],
                ['Sắt (Fe, Z=26)', () => { setCatFilter('all'); setPeriodFilter(0); setSearch(''); setSelected(ELEMENTS[25]); }],
              ] as const
            ).map(([lbl, fn]) => (
              <button
                key={lbl}
                type="button"
                onClick={fn}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-accent-500 hover:bg-surface-muted hover:text-ink"
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                <input
                  className="input py-1.5 pl-8 text-xs"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm theo Z, ký hiệu (Fe, Au), tên nguyên tố..."
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as 'all' | ElementCategory)}
                className="input w-auto py-1.5 text-xs"
              >
                <option value="all">Tất cả nhóm chất (118)</option>
                {(Object.keys(CATEGORY_META) as ElementCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_META[k].label}
                  </option>
                ))}
              </select>
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(Number(e.target.value))}
                className="input w-auto py-1.5 text-xs"
              >
                <option value={0}>Mọi chu kỳ</option>
                {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                  <option key={p} value={p}>
                    Chu kỳ {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="text-ink-muted">Đang hiển thị {filtered.length}/118 nguyên tố</span>
            </div>

            <div className="grid max-h-[420px] grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-6 md:grid-cols-9">
              {filtered.map((el) => (
                <button
                  key={el.z}
                  type="button"
                  onClick={() => setSelected(el)}
                  className={`rounded-xl border p-2 text-left transition-transform hover:scale-[1.03] ${
                    CATEGORY_META[el.category].cls
                  } ${selected.z === el.z ? 'ring-2 ring-accent-500' : ''}`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px] opacity-75">
                    <span>{el.z}</span>
                    <span>{el.mass}</span>
                  </div>
                  <p className="text-base font-bold leading-tight">{el.sym}</p>
                  <p className="truncate text-[10px]">{el.name}</p>
                </button>
              ))}
            </div>
          </div>

          <div className={`h-fit space-y-3 rounded-2xl border p-4 text-xs ${CATEGORY_META[selected.category].cls}`}>
            <div className="flex items-center justify-between font-mono text-xs opacity-80">
              <span>Z = {selected.z}</span>
              <span>
                Chu kỳ {selected.period} • Nhóm {selected.group}
              </span>
            </div>
            <div>
              <p className="text-3xl font-bold leading-none">{selected.sym}</p>
              <p className="mt-1 text-base font-semibold">{selected.name}</p>
              <span className="mt-1.5 inline-block rounded-full border border-current/25 px-2 py-0.5 text-[11px] font-medium">
                {CATEGORY_META[selected.category].label}
              </span>
            </div>
            <div className="space-y-1.5 border-t border-current/20 pt-3 font-mono">
              <p>Nguyên tử khối: <strong>{selected.mass} amu</strong></p>
              <p>Số nơtron (ước tính): <strong>{approxNeutrons !== null ? approxNeutrons : '—'}</strong></p>
              <p>Cấu hình e: <strong>{selected.config}</strong></p>
              <p>Độ âm điện (Pauling): <strong>{selected.en}</strong></p>
              <p>Số oxi hóa phổ biến: <strong>{selected.ox}</strong></p>
            </div>
          </div>
        </div>
        </div>
      )}

      {tab === 'mindmap' && (
        <div className="grid gap-4 lg:grid-cols-[310px_1fr]">
          <div className="space-y-3 rounded-xl border border-line bg-surface p-4 text-xs">
            <h3 className="text-sm font-semibold text-ink">Chỉnh sửa nhánh Sơ đồ tư duy</h3>
            <div>
              <label className="label">Chủ đề trung tâm</label>
              <input
                className="input text-xs"
                value={mindmap.label}
                onChange={(e) => setMindmap((prev) => ({ ...prev, label: e.target.value }))}
              />
            </div>

            <div className="space-y-2 border-t border-line pt-3">
              <label className="label">Thêm nhánh mới vào</label>
              <select
                className="input text-xs"
                value={targetParentId}
                onChange={(e) => setTargetParentId(e.target.value)}
              >
                {flatNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <input
                className="input text-xs"
                placeholder="Tên nhánh kiến thức..."
                value={newBranchLabel}
                onChange={(e) => setNewBranchLabel(e.target.value)}
              />
              <textarea
                className="input min-h-[64px] text-xs"
                placeholder="Tóm tắt chi tiết (hiện khi bấm vào nhánh)..."
                value={newBranchSummary}
                onChange={(e) => setNewBranchSummary(e.target.value)}
              />
              <button type="button" onClick={addMindmapChild} className="btn-accent w-full text-xs">
                <Plus className="h-3.5 w-3.5" /> Thêm nhánh
              </button>
            </div>

            <div className="max-h-44 space-y-1 overflow-y-auto border-t border-line pt-3">
              <p className="font-medium text-ink-muted">Các nhánh hiện có</p>
              {flatNodes.slice(1).map((n) => (
                <div key={n.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted/70 px-2.5 py-1.5">
                  <span className="truncate text-ink">{n.label}</span>
                  <button
                    type="button"
                    onClick={() => removeMindmapNode(n.id)}
                    className="text-ink-muted hover:text-status-danger"
                    title="Xóa nhánh"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <InteractiveMindmap data={mindmap} title={mindmap.label} height={440} />
        </div>
      )}

      {tab === 'scratch' && (
        <Suspense fallback={<p className="text-xs text-ink-muted">Đang tải bảng nháp...</p>}>
          <LazyScratchpad open onClose={() => setTab('table')} />
        </Suspense>
      )}

      {/* Formula & Atomic Relation Readout */}
      <div className="rounded-xl border border-line bg-surface p-3.5 text-xs">
        <p className="mb-1 font-semibold text-ink-muted">Hệ thức cấu tạo nguyên tử & Liên kết hóa học</p>
        <div className="overflow-x-auto text-sm text-ink">
          <MathText
            text={`$$Z = p = e = ${selected.z}, \\quad A \\approx Z + N ${approxNeutrons !== null ? `= ${selected.z} + ${approxNeutrons}` : ''}, \\quad \\Delta\\chi \\ge 1.7 \\Rightarrow \\text{Liên kết ion}$$`}
          />
        </div>
      </div>

      <LabQuickQuizCard
        labId="legacy-chemistry-periodic"
        subject="hoa_hoc"
        title="Kiểm tra nhanh Bảng tuần hoàn & Liên kết (+30 MLC · +40 EXP)"
        questions={CHEM_PERIODIC_QUIZ}
      />
    </div>
  );
}
