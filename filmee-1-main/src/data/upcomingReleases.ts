export interface Release {
    date: string; // YYYY-MM-DD
    title: string;
    type: string;
    platform: string;
}

export const UPCOMING_RELEASES: Release[] = [
    // December 2025
    { date: '2025-12-01', title: 'Love Is Blind: Italy (Season 1)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-01', title: 'Troll 2', type: 'Movie', platform: 'Netflix' },
    { date: '2025-12-02', title: 'Sean Combs: The Reckoning', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-02', title: 'Oh. What. Fun.', type: 'Movie', platform: 'Amazon' },
    { date: '2025-12-04', title: 'The Abandons (Season 1)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-04', title: 'Madhura Kanakku', type: 'Movie', platform: 'Malayalam' },
    { date: '2025-12-05', title: 'Akhanda 2: Thaandavam', type: 'Movie', platform: 'Telugu' },
    { date: '2025-12-05', title: 'Dhurandhar', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-05', title: "Five Nights at Freddy's 2", type: 'Movie', platform: 'Wide' },
    { date: '2025-12-05', title: 'Spartacus: House of Ashur (Season 1)', type: 'TV Show', platform: 'Starz' },
    { date: '2025-12-05', title: 'Kalamkaval', type: 'Movie', platform: 'Malayalam' },
    { date: '2025-12-05', title: 'Pongala', type: 'Movie', platform: 'Malayalam' },
    { date: '2025-12-05', title: 'Lockdown', type: 'Movie', platform: 'Tamil' },
    { date: '2025-12-09', title: 'Real Kashmir Football Club', type: 'Web Series', platform: 'Hindi' },
    { date: '2025-12-10', title: 'Percy Jackson and the Olympians (Season 2)', type: 'TV Show', platform: 'Disney+' },
    { date: '2025-12-10', title: 'Record of Ragnarok (Season 3)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-11', title: 'Tomb Raider: The Legend of Lara Croft (Season 2)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-12', title: 'Kis Kisko Pyaar Karoon 2', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-12', title: 'Mere Raho', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-12', title: 'Wake Up Dead Man: A Knives Out Mystery', type: 'Movie', platform: 'Netflix' },
    { date: '2025-12-12', title: 'Taylor Swift | The Eras Tour (End of an Era)', type: 'TV Show', platform: 'Disney+' },
    { date: '2025-12-12', title: 'Christmas Karma', type: 'Movie', platform: 'English' },
    { date: '2025-12-12', title: 'Vaa Vaathiyaar', type: 'Movie', platform: 'Tamil' },
    { date: '2025-12-14', title: 'Sardar 2', type: 'Movie', platform: 'Tamil' },
    { date: '2025-12-17', title: 'Fallout (Season 2)', type: 'TV Show', platform: 'Prime Video' },
    { date: '2025-12-18', title: 'Emily in Paris (Season 5)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-18', title: 'LIK: Love Insurance Kompany', type: 'Movie', platform: 'Tamil' },
    { date: '2025-12-19', title: 'Avatar: Fire and Ash', type: 'Movie', platform: 'English' },
    { date: '2025-12-19', title: 'Durlabh Prasad Ki Doosri Shadi', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-19', title: 'The SpongeBob Movie: Search for SquarePants', type: 'Movie', platform: 'Wide' },
    { date: '2025-12-25', title: 'Ikkis', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-25', title: 'Anaconda', type: 'Movie', platform: 'Wide' },
    { date: '2025-12-25', title: 'Stranger Things (Season 5, Vol 2)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-25', title: 'Tu Meri Main Tera Main Tera Tu Meri', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-31', title: 'Karmaanya', type: 'Movie', platform: 'Hindi' },
    { date: '2025-12-31', title: 'Stranger Things (Season 5, Vol 3)', type: 'TV Show', platform: 'Netflix' },
    { date: '2025-12-31', title: 'Game of Loans', type: 'Movie', platform: 'Tamil' },

    // January 2026
    { date: '2026-01-02', title: 'SOULM8TE', type: 'Movie', platform: 'Theaters' },
    { date: '2026-01-09', title: 'The Raja Saab', type: 'Movie', platform: 'Telugu' },
    { date: '2026-01-09', title: 'Greenland 2: Migration', type: 'Movie', platform: 'Theaters' },
    { date: '2026-01-09', title: 'Jana Nayagan', type: 'Movie', platform: 'Tamil' },
    { date: '2026-01-10', title: 'Mana ShankaraVaraprasad Garu', type: 'Movie', platform: 'Telugu' },
    { date: '2026-01-14', title: 'Parasakthi', type: 'Movie', platform: 'Tamil' },
    { date: '2026-01-15', title: 'Rahu Ketu', type: 'Movie', platform: 'Hindi' },
    { date: '2026-01-15', title: 'Star Trek: Starfleet Academy', type: 'TV Show', platform: 'Paramount+' },
    { date: '2026-01-15', title: 'Bhartha Mahasayulaku Wignyapthi', type: 'Movie', platform: 'Telugu' },
    { date: '2026-01-15', title: 'AnaganagaOkaRaju', type: 'Movie', platform: 'Telugu' },
    { date: '2026-01-16', title: '28 Years Later: The Bone Temple', type: 'Movie', platform: 'Theaters' },
    { date: '2026-01-18', title: 'A Knight of the Seven Kingdoms (Season 1)', type: 'TV Show', platform: 'HBO' },
    { date: '2026-01-23', title: 'Border 2', type: 'Movie', platform: 'Hindi' },
    { date: '2026-01-30', title: 'Haunted 3D: Ghosts Of The Past', type: 'Movie', platform: 'Hindi' },
    { date: '2026-01-30', title: 'Aang: The Last Airbender', type: 'Movie', platform: 'Animation' },

    // February 2026
    { date: '2026-02-06', title: 'Vadh 2', type: 'Movie', platform: 'Hindi' },
    { date: '2026-02-13', title: 'Tu Yaa Main', type: 'Movie', platform: 'Hindi' },
    { date: '2026-02-13', title: 'O Romeo', type: 'Movie', platform: 'Hindi' },
    { date: '2026-02-13', title: 'GOAT (Global release)', type: 'Movie', platform: 'Theaters' },
    { date: '2026-02-13', title: 'Wuthering Heights', type: 'Movie', platform: 'Theaters' },
    { date: '2026-02-13', title: 'Swayambhu', type: 'Movie', platform: 'Telugu' },
    { date: '2026-02-20', title: 'Do Deewane Seher Mein', type: 'Movie', platform: 'Hindi' },
    { date: '2026-02-27', title: 'Mardaani 3', type: 'Movie', platform: 'Hindi' },
    { date: '2026-02-27', title: 'Scream 7', type: 'Movie', platform: 'Theaters' },
    { date: '2026-02-27', title: 'The Cat in the Hat', type: 'Movie', platform: 'Animation' },

    // March 2026
    { date: '2026-03-04', title: 'Pati Patni Aur Woh Do', type: 'Movie', platform: 'Hindi' },
    { date: '2026-03-06', title: 'Hoppers', type: 'Movie', platform: 'Pixar' },
    { date: '2026-03-13', title: 'Gabru', type: 'Movie', platform: 'Hindi' },
    { date: '2026-03-19', title: 'Toxic', type: 'Movie', platform: 'Kannada, Hindi, Telugu, Tamil, Malayalam' },
    { date: '2026-03-19', title: 'Dacoit', type: 'Movie', platform: 'Hindi, Telugu' },
    { date: '2026-03-19', title: 'Dhamaal 4', type: 'Movie', platform: 'Hindi' },
    { date: '2026-03-20', title: 'Project Hail Mary', type: 'Movie', platform: 'Theaters' },
    { date: '2026-03-20', title: 'Love and War', type: 'Movie', platform: 'Hindi' },
    { date: '2026-03-26', title: 'The Paradise', type: 'Movie', platform: 'Hindi' },

    // April 2026
    { date: '2026-04-03', title: 'Awarapan 2', type: 'Movie', platform: 'Hindi' },
    { date: '2026-04-03', title: 'The Super Mario Galaxy Movie', type: 'Movie', platform: 'Theaters' },
    { date: '2026-04-10', title: 'Vishwambhara', type: 'Movie', platform: 'Telugu' },
    { date: '2026-04-15', title: 'Patriot', type: 'Movie', platform: 'Malayalam' },
    { date: '2026-04-17', title: 'Alpha', type: 'Movie', platform: 'Hindi' },
    { date: '2026-04-30', title: 'Bhooth Bangla', type: 'Movie', platform: 'Hindi' },

    // May 2026
    { date: '2026-05-01', title: 'Raja Shivaji', type: 'Movie', platform: 'Marathi/Hindi' },
    { date: '2026-05-01', title: 'The Devil Wears Prada 2', type: 'Movie', platform: 'Theaters' },
    { date: '2026-05-01', title: 'Avengers: Doomsday', type: 'Movie', platform: 'English' },
    { date: '2026-05-15', title: 'Vvan - Force of the Forrest', type: 'Movie', platform: 'Hindi' },
    { date: '2026-05-15', title: 'Mortal Kombat II', type: 'Movie', platform: 'English' },
    { date: '2026-05-22', title: 'The Mandalorian & Grogu', type: 'Movie', platform: 'Theaters' },

    // June 2026
    { date: '2026-06-05', title: 'Hai Jawani Toh Ishq Hona Hai', type: 'Movie', platform: 'Hindi' },
    { date: '2026-06-05', title: 'Masters of the Universe', type: 'Movie', platform: 'Theaters' },
    { date: '2026-06-19', title: 'Toy Story 5', type: 'Movie', platform: 'Theaters' },
    { date: '2026-06-26', title: 'Supergirl: Woman of Tomorrow', type: 'Movie', platform: 'Theaters' },

    // July 2026
    { date: '2026-07-01', title: 'Sajid Khan\'s Next (Untitled)', type: 'Movie', platform: 'Hindi' },
    { date: '2026-07-17', title: 'The Odyssey', type: 'Movie', platform: 'English' },
    { date: '2026-07-31', title: 'Spider-Man: Brand New Day', type: 'Movie', platform: 'English' },

    // August 2026
    { date: '2026-08-14', title: 'Naagzilla', type: 'Movie', platform: 'Hindi' },
    { date: '2026-08-14', title: 'Jailer 2', type: 'Movie', platform: 'Tamil' },
    { date: '2026-08-14', title: 'Fauzi', type: 'Movie', platform: 'Hindi' },

    // September 2026
    { date: '2026-09-04', title: 'How to Rob a Bank', type: 'Movie', platform: 'Theaters' },
    { date: '2026-09-11', title: 'Clayface', type: 'Movie', platform: 'DC/Theaters' },

    // October 2026
    { date: '2026-10-02', title: 'Drishyam 3', type: 'Movie', platform: 'Hindi' },
    { date: '2026-10-09', title: 'Teenage Mutant Ninja Turtles 2', type: 'Movie', platform: 'Animation' },
    { date: '2026-10-16', title: 'Street Fighter', type: 'Movie', platform: 'Theaters' },
    { date: '2026-10-20', title: 'Vayuputra', type: 'Movie', platform: 'Hindi' },
    { date: '2026-10-23', title: 'Untitled Jordan Peele Film', type: 'Movie', platform: 'Theaters' },

    // November 2026
    { date: '2026-11-06', title: 'Ramayana Part 1', type: 'Movie', platform: 'Hindi' },
    { date: '2026-11-20', title: 'The Hunger Games: Sunrise on the Reaping', type: 'Movie', platform: 'Theaters' },

    // December 2026
    { date: '2026-12-04', title: 'Chamunda', type: 'Movie', platform: 'Hindi' },
    { date: '2026-12-18', title: 'Dune: Part Three', type: 'Movie', platform: 'Theaters' },
    { date: '2026-12-23', title: 'Mahavatar', type: 'Movie', platform: 'Hindi' },

    // 2027
    { date: '2027-01-21', title: 'The Pride Of Bharat: Chhatrapati Shivaji Maharaj', type: 'Movie', platform: 'Hindi, Tamil, Telugu' },

    // TBA 2026 - Putting at end of year
    { date: '2026-12-31', title: 'Welcome to the Jungle', type: 'Movie', platform: 'Hindi' },
    { date: '2026-12-31', title: 'King', type: 'Movie', platform: 'Hindi' },
    { date: '2026-12-31', title: 'Dragon (NTRNeel)', type: 'Movie', platform: 'Telugu' },
    { date: '2026-12-31', title: 'Lahore 1947', type: 'Movie', platform: 'Hindi' },
    { date: '2026-12-31', title: 'Baap', type: 'Movie', platform: 'Hindi' },
    { date: '2026-12-31', title: 'Soorya', type: 'Movie', platform: 'Hindi' },
];
