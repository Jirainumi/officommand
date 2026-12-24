import type { Language } from './language';
import type { Persona } from './persona';

const list = (names: string) => names.trim().split(/\s+/);

/**
 * First names that are clearly read as one gender in their own country. All four lists have the same length:
 * a persona keeps its position when the language changes.
 */
export const NAMES: Record<Language, Record<Persona['gender'], string[]>> = {
  tr: {
    female: list(`
      Elif Zeynep Ayşe Merve Esra Büşra Selin Ceren Gizem Ebru
      Pınar Sevgi Nazlı Melis Defne Ece İrem Tuğba Hande Burcu
      Şule Nermin Gülşen Aslı Begüm Berrin Canan Didem Emine Fatma
      Hatice Kübra Leyla Meryem Nilgün Özlem Rabia Seda Tülay Yasemin`),
    male: list(`
      Ahmet Mehmet Mustafa Emre Burak Kerem Murat Hakan Serkan Onur
      Tolga Volkan Cem Kaan Barış Ozan Selim Tarık Yusuf İbrahim
      Oğuz Halil Hüseyin Hasan Kemal Levent Okan Orhan Sinan Uğur
      Berk Batuhan Alper Erdem Ferhat Gökhan İsmail Koray Mert Yiğit`),
  },
  en: {
    female: list(`
      Emma Olivia Sophia Charlotte Amelia Grace Hannah Lucy Alice Clara
      Ruby Ella Chloe Emily Abigail Sarah Laura Julia Rachel Rebecca
      Victoria Megan Natalie Diana Helen Nora Audrey Stella Violet Hazel
      Ivy Rose Molly Daisy Eleanor Caroline Margaret Katherine Penelope Beatrice`),
    male: list(`
      James William Henry Oliver Jack Thomas George Samuel Daniel Benjamin
      Lucas Ethan Noah Liam Jacob Matthew David Joseph Andrew Nathan
      Simon Peter Edward Arthur Oscar Felix Hugo Leo Max Isaac
      Adam Victor Patrick Walter Martin Philip Theodore Frederick Harold Stanley`),
  },
};
