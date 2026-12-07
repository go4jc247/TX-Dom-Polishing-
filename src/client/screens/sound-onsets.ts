// Where each sound file starts to be heard, in seconds, sealed with the file's bytes. Written by
// `node tools/onsets.ts`, not by hand: test/unit/tools/onsets.test.ts fails once a file or an onset changes.

export const ONSETS: Readonly<Record<string, { file: string; onset: number; seal: string }>> = {
  click: {
    file: "sfx-click.mp3",
    onset: 0.0739,
    seal: "470c77a8bb4ebd1d7d7c924a640f74ca849616d5d05f0b2c3749749ac96e89f6",
  },
  invalid: {
    file: "sfx-invalid.mp3",
    onset: 0.0468,
    seal: "f34245d6b2a03ad34a6299b97e4b5ab09229b0a33d75d6ab952303e66dfbed83",
  },
  play1: {
    file: "sfx-play1.mp3",
    onset: 0.0194,
    seal: "5fe08df6bba31809a134207a4b390563f4f10346da568c255bd4aa236ee880fc",
  },
  play3: {
    file: "sfx-play3.mp3",
    onset: 0.0212,
    seal: "853ad7d200f33af78ede665ac837b18be3601c19dc602696ae848a20b78a711b",
  },
  shuffle: {
    file: "sfx-shuffle.mp3",
    onset: 0.0472,
    seal: "66f3e1000467b74a195b568af1e05772ef425fe6357b9a8230b117f93cbc2912",
  },
  lose: {
    file: "lose-song.mp3",
    onset: 0.1396,
    seal: "bd23165c08dfd678a2cc4ae7fa9e74e01859eeac823eba36718db87032f1f96e",
  },
  win: {
    file: "win-song.mp3",
    onset: 0,
    seal: "be3a53485784dd0dc8c4cbf09936f74e99736f0afef632c1d131ec6a587ae16f",
  },
  bgm1: {
    file: "bgm1.mp3",
    onset: 1.0731,
    seal: "de09e77b63cc5f5b07b0a7d821ae50d041664fa3b389813851f29d9e1b9129d1",
  },
  bgm2: {
    file: "bgm2.mp3",
    onset: 0.1087,
    seal: "0f29ee3a6046c3b6ba2437ce0bb6ac25b97246e74f76552ee56632213fa3dab1",
  },
  bgm3: {
    file: "bgm3.mp3",
    onset: 0.1308,
    seal: "16f0929afaac812cfd79cd22dc0a49cd2d494150280a52b947682b57085cbae2",
  },
};
