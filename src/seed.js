export const SEED_DATA = {
  music: {
    items: [
      {
        id: 'm1',
        title: 'Kid A',
        creator: 'Radiohead',
        year: 2000,
        score: 98,
        plays: 1,
        lastDate: '2023-10-18',
        format: 'Vinyl',
        owned: true,
        genres: ['Art Rock', 'Electronic'],
        palette: 0
      },
      {
        id: 'm2',
        title: 'Music Has the Right to Children',
        creator: 'Boards of Canada',
        year: 1998,
        score: 95,
        plays: 1,
        lastDate: '2015-06-12',
        format: 'Vinyl',
        owned: true,
        genres: ['IDM', 'Downtempo'],
        palette: 1
      },
      {
        id: 'm3',
        title: 'To Pimp a Butterfly',
        creator: 'Kendrick Lamar',
        year: 2015,
        score: 100,
        plays: 4,
        lastDate: '2025-04-09',
        format: 'Vinyl',
        owned: true,
        genres: ['Conscious Hip Hop', 'Jazz Rap'],
        palette: 3
      },
      {
        id: 'm4',
        title: 'Dummy',
        creator: 'Portishead',
        year: 1994,
        score: 93,
        plays: 2,
        lastDate: '2021-02-14',
        format: 'CD',
        owned: true,
        genres: ['Trip Hop', 'Downtempo'],
        palette: 5
      },
      {
        id: 'm5',
        title: 'Homogenic',
        creator: 'Björk',
        year: 1997,
        score: 94,
        plays: 1,
        lastDate: '2022-08-30',
        format: 'Vinyl',
        owned: true,
        genres: ['Art Pop', 'Electronic'],
        palette: 2
      },
      {
        id: 'm6',
        title: 'Selected Ambient Works 85–92',
        creator: 'Aphex Twin',
        year: 1992,
        score: 92,
        plays: 3,
        lastDate: '2026-09-11',
        format: 'Digital',
        owned: false,
        genres: ['Ambient Techno', 'IDM'],
        palette: 4
      },
      {
        id: 'm7',
        title: 'Endtroducing.....',
        creator: 'DJ Shadow',
        year: 1996,
        score: 89,
        plays: 1,
        lastDate: '2019-11-03',
        format: 'CD',
        owned: true,
        genres: ['Instrumental Hip Hop', 'Plunderphonics'],
        palette: 1
      }
    ],
    queue: [
      { id: 'mq1', title: 'Vespertine', creator: 'Björk', year: 2001, criticScore: 93, format: 'Vinyl', note: 'Winter evening headphone spin', palette: 2 },
      { id: 'mq2', title: 'Loveless', creator: 'my bloody valentine', year: 1991, criticScore: 96, format: 'Vinyl', note: '2018 analog remaster pressing', palette: 5 },
      { id: 'mq3', title: 'Untrue', creator: 'Burial', year: 2007, criticScore: 92, format: 'Digital', note: 'Late night rain listen', palette: 0 }
    ]
  },

  watch: {
    items: [
      {
        id: 'w1',
        mediaType: 'Movie',
        title: 'Blade Runner 2049',
        creator: 'Denis Villeneuve',
        year: 2017,
        score: 96,
        watches: 1,
        watchDates: ['2021-11-04'],
        lastDate: '2021-11-04',
        format: '4K UHD',
        owned: true,
        genres: ['Sci-Fi', 'Neo-Noir'],
        palette: 2
      },
      {
        id: 'w2',
        mediaType: 'TV Show',
        title: 'Twin Peaks',
        creator: 'David Lynch & Mark Frost',
        year: 1990,
        score: 95,
        watches: 1,
        progress: 'S2E22 (Complete)',
        watchDates: ['2014-10-20'],
        lastDate: '2014-10-20',
        format: 'Blu-ray',
        owned: true,
        genres: ['Mystery', 'Surrealism'],
        palette: 5
      },
      {
        id: 'w3',
        mediaType: 'Movie',
        title: 'Parasite',
        creator: 'Bong Joon-ho',
        year: 2019,
        score: 98,
        watches: 2,
        watchDates: ['2020-02-10', '2024-06-18'],
        lastDate: '2024-06-18',
        format: '4K UHD',
        owned: true,
        genres: ['Thriller', 'Drama'],
        palette: 4
      },
      {
        id: 'w4',
        mediaType: 'TV Show',
        title: 'Severance',
        creator: 'Dan Erickson',
        year: 2022,
        score: 93,
        watches: 1,
        progress: 'S2E10',
        watchDates: ['2025-03-21'],
        lastDate: '2025-03-21',
        format: 'Digital',
        owned: false,
        genres: ['Sci-Fi', 'Psychological Thriller'],
        palette: 0
      },
      {
        id: 'w5',
        mediaType: 'Movie',
        title: 'Akira',
        creator: 'Katsuhiro Otomo',
        year: 1988,
        score: 92,
        watches: 1,
        watchDates: ['2019-07-16'],
        lastDate: '2019-07-16',
        format: '4K UHD',
        owned: true,
        genres: ['Cyberpunk', 'Animation'],
        palette: 1
      },
      {
        id: 'w6',
        mediaType: 'Movie',
        title: 'Dune: Part Two',
        creator: 'Denis Villeneuve',
        year: 2024,
        score: 94,
        watches: 2,
        watchDates: ['2024-03-02', '2026-08-14'],
        lastDate: '2026-08-14',
        format: '4K UHD',
        owned: true,
        genres: ['Sci-Fi', 'Adventure'],
        palette: 1
      }
    ],
    queue: [
      { id: 'wq1', mediaType: 'Movie', title: 'Stalker', creator: 'Andrei Tarkovsky', year: 1979, criticScore: 95, format: 'Blu-ray', note: 'Criterion Blu-ray on shelf', palette: 4 },
      { id: 'wq2', mediaType: 'TV Show', title: 'Andor', creator: 'Tony Gilroy', year: 2022, criticScore: 92, format: 'Digital', note: 'Season 1 & 2 binge', palette: 0 },
      { id: 'wq3', mediaType: 'Movie', title: 'Perfect Days', creator: 'Wim Wenders', year: 2023, criticScore: 90, format: 'Blu-ray', note: 'Sunday afternoon watch', palette: 2 }
    ]
  },

  books: {
    items: [
      {
        id: 'b1',
        title: 'The Left Hand of Darkness',
        creator: 'Ursula K. Le Guin',
        year: 1969,
        pages: 304,
        score: 96,
        reads: 1,
        readDates: ['2020-01-19'],
        lastDate: '2020-01-19',
        format: 'Paperback',
        owned: true,
        genres: ['Sci-Fi', 'Speculative'],
        palette: 2
      },
      {
        id: 'b2',
        title: 'Dune',
        creator: 'Frank Herbert',
        year: 1965,
        pages: 688,
        score: 97,
        reads: 2,
        readDates: ['2016-05-11', '2023-12-02'],
        lastDate: '2023-12-02',
        format: 'Hardcover',
        owned: true,
        genres: ['Sci-Fi', 'Space Opera'],
        palette: 1
      },
      {
        id: 'b3',
        title: 'Piranesi',
        creator: 'Susanna Clarke',
        year: 2020,
        pages: 272,
        score: 92,
        reads: 1,
        readDates: ['2022-04-08'],
        lastDate: '2022-04-08',
        format: 'Hardcover',
        owned: true,
        genres: ['Fantasy', 'Mystery'],
        palette: 0
      },
      {
        id: 'b4',
        title: 'Neuromancer',
        creator: 'William Gibson',
        year: 1984,
        pages: 271,
        score: 89,
        reads: 1,
        readDates: ['2015-08-24'],
        lastDate: '2015-08-24',
        format: 'Paperback',
        owned: true,
        genres: ['Cyberpunk', 'Sci-Fi'],
        palette: 3
      },
      {
        id: 'b5',
        title: 'Blood Meridian',
        creator: 'Cormac McCarthy',
        year: 1985,
        pages: 337,
        score: 95,
        reads: 1,
        readDates: ['2024-11-15'],
        lastDate: '2024-11-15',
        format: 'Paperback',
        owned: true,
        genres: ['Literary Fiction', 'Western'],
        palette: 5
      },
      {
        id: 'b6',
        title: 'The Name of the Wind',
        creator: 'Patrick Rothfuss',
        year: 2007,
        pages: 662,
        score: 88,
        reads: 2,
        readDates: ['2017-03-10', '2026-02-20'],
        lastDate: '2026-02-20',
        format: 'E-book',
        owned: false,
        genres: ['Epic Fantasy'],
        palette: 4
      }
    ],
    queue: [
      { id: 'bq1', title: 'The Book of the New Sun', creator: 'Gene Wolfe', year: 1980, pages: 950, format: 'Hardcover', note: 'Omnibus edition on bedroom shelf', palette: 3 },
      { id: 'bq2', title: 'Hyperion', creator: 'Dan Simmons', year: 1989, pages: 482, format: 'Paperback', note: 'Next sci-fi priority', palette: 1 },
      { id: 'bq3', title: 'Project Hail Mary', creator: 'Andy Weir', year: 2021, pages: 496, format: 'Audiobook', note: 'Commute listen queued', palette: 2 }
    ]
  },

  games: {
    items: [
      {
        id: 'g1',
        title: 'Outer Wilds',
        creator: 'Mobius Digital',
        year: 2019,
        score: 98,
        hours: 28.5,
        status: 'Beaten',
        purchaseDate: '2020-06-18',
        lastDate: '2021-08-12',
        format: 'Steam',
        owned: true,
        genres: ['Exploration', 'Mystery'],
        palette: 1,
        dlcs: [
          { id: 'g1-dlc1', title: 'Echoes of the Eye', year: 2021, score: 94, status: 'Backlog', format: 'DLC' }
        ]
      },
      {
        id: 'g2',
        title: 'Disco Elysium — The Final Cut',
        creator: 'ZA/UM',
        year: 2019,
        score: 97,
        hours: 3.5,
        status: 'Backlog',
        purchaseDate: '2021-12-23',
        lastDate: '2022-01-04',
        format: 'Steam',
        owned: true,
        genres: ['CRPG', 'Narrative'],
        palette: 5,
        dlcs: []
      },
      {
        id: 'g3',
        title: 'Elden Ring',
        creator: 'FromSoftware',
        year: 2022,
        score: 96,
        hours: 118.0,
        status: 'Beaten',
        purchaseDate: '2022-02-25',
        lastDate: '2024-07-19',
        format: 'Steam',
        owned: true,
        genres: ['Action RPG', 'Open World'],
        palette: 1,
        dlcs: [
          { id: 'g3-dlc1', title: 'Shadow of the Erdtree', year: 2024, score: 95, status: 'Beaten', format: 'DLC' }
        ]
      },
      {
        id: 'g4',
        title: 'Bloodborne',
        creator: 'FromSoftware',
        year: 2015,
        score: 96,
        hours: 64.0,
        status: '100%',
        purchaseDate: '2016-03-14',
        lastDate: '2016-05-02',
        format: 'PS5 / Physical',
        owned: true,
        genres: ['Action RPG', 'Gothic Horror'],
        palette: 5,
        dlcs: [
          { id: 'g4-dlc1', title: 'The Old Hunters', year: 2015, score: 97, status: '100%', format: 'DLC' }
        ]
      },
      {
        id: 'g5',
        title: "Baldur's Gate 3",
        creator: 'Larian Studios',
        year: 2023,
        score: 98,
        hours: 82.0,
        status: 'Playing',
        purchaseDate: '2023-08-03',
        lastDate: '2026-11-28',
        format: 'Steam',
        owned: true,
        genres: ['CRPG', 'Turn-Based'],
        palette: 3,
        dlcs: []
      },
      {
        id: 'g6',
        title: 'Hollow Knight',
        creator: 'Team Cherry',
        year: 2017,
        score: 94,
        hours: 0,
        status: 'Backlog',
        purchaseDate: '2019-11-29',
        lastDate: null,
        format: 'Switch Physical',
        owned: true,
        genres: ['Metroidvania', 'Platformer'],
        palette: 0,
        dlcs: []
      }
    ],
    queue: [
      { id: 'gq1', title: 'Citizen Sleeper', creator: 'Jump Over The Age', year: 2022, criticScore: 85, format: 'Steam', note: 'Short narrative RPG (~8h)', palette: 0 },
      { id: 'gq2', title: 'Return of the Obra Dinn', creator: 'Lucas Pope', year: 2018, criticScore: 91, format: 'Switch Physical', note: 'Deductive mystery weekend', palette: 4 },
      { id: 'gq3', title: 'Signalis', creator: 'rose-engine', year: 2022, criticScore: 87, format: 'PS5 / Physical', note: 'Classic survival horror', palette: 5 }
    ]
  }
};
