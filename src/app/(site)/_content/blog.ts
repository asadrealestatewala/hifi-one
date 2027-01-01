// News and media posts. Post 5 was copied from the old hifimarketing.co blog (snapshot of 2026-10-31); newer posts are written here.
// Newest first: the News & media page lists them in this order.
// `description` is the search-result snippet (about 150 characters); without it the first paragraph is used.
// `alt` describes an image for search engines and screen readers; without it the image is treated as decorative.
type PostImage = { src: string; width: number; height: number; alt?: string };
// `list` is a ticked list; `gallery` shows its images side by side (stacked on phones); `video` plays muted until the reader turns the sound on and
// can carry a WebVTT captions file; `store` is an official store badge linking to an app listing.
export type PostBlock =
  | { type: "paragraph" | "heading"; text: string }
  | ({ type: "image" } & PostImage)
  | { type: "list"; items: string[] }
  | { type: "gallery"; images: PostImage[] }
  | { type: "video"; src: string; poster: string; width: number; height: number; title: string; captions?: string }
  | { type: "store"; store: "google-play"; href: string; label: string };
export type Post = { id: number; slug: string; title: string; date: string; description?: string; keywords?: string[]; cover: { src: string; width: number; height: number; alt?: string }; blocks: PostBlock[] };

export const POSTS: Post[] = [
  {
    id: 16,
    slug: "16",
    title: "Hifi Signs MOU with Sardar Ji Indian Cosmetics for the Launch of Keshveda Ayurvedic",
    date: "2027-01-01",
    description: "Hifi's North Region Asia team signed an MOU with Sardar Ji Indian Cosmetics as Strategic and Marketing Consultant for the launch of Keshveda Ayurvedic.",
    keywords: ["Keshveda Ayurvedic", "Sardar Ji Indian Cosmetics", "MOU signing", "brand launch Pakistan", "strategic and marketing consultant", "brand launch strategy", "Hifi Marketing & Technologies"],
    cover: {"src": "/site/uploads/1797000060_hifi-keshveda-ayurvedic-mou-signing-cover.jpg", "width": 1600, "height": 900, "alt": "MOU signing ceremony: Hifi Marketing and Technologies and Sardar Ji Indian Cosmetics sign for the launch of Keshveda Ayurvedic"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000060_hifi-keshveda-ayurvedic-mou-signing-cover.jpg", "width": 1600, "height": 900, "alt": "MOU signing ceremony: Hifi Marketing and Technologies and Sardar Ji Indian Cosmetics sign for the launch of Keshveda Ayurvedic"},
      {"type": "paragraph", "text": "A new brand needs more than a good range. It needs a clear position, a voice people recognise and a launch that reaches the right audience from day one. That is the work behind our latest partnership: on 25 December 2026, the North Region Asia team of Hifi Marketing and Technologies signed a Memorandum of Understanding with Sardar Ji Indian Cosmetics for the launch of Keshveda Ayurvedic."},
      {"type": "paragraph", "text": "Under the MOU, Hifi joins the company as Strategic and Marketing Consultant, working alongside the Client's team from launch planning through to monthly reporting."},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000061_hifi-keshveda-ayurvedic-mou-signing-carousel-1.jpg", "width": 1080, "height": 1350, "alt": "Strategy and marketing for the launch of Keshveda Ayurvedic: MOU signing between Hifi Marketing and Technologies and Sardar Ji Indian Cosmetics"}, {"src": "/site/uploads/1797000062_hifi-keshveda-ayurvedic-mou-signing-carousel-2.jpg", "width": 1080, "height": 1350, "alt": "A Memorandum of Understanding, signed: Hifi's North Region Asia team joins Sardar Ji Indian Cosmetics as Strategic and Marketing Consultant"}]},
      {"type": "heading", "text": "The Signing Ceremony"},
      {"type": "paragraph", "text": "The MOU was signed in person by both teams, with the Keshveda Ayurvedic range on the table. It was a simple ceremony with a clear purpose: two teams agreeing on one launch and on who is responsible for what."},
      {"type": "heading", "text": "Hifi's Role: Strategic and Marketing Consultant"},
      {"type": "paragraph", "text": "Our role goes beyond running pages and adverts. As Strategic and Marketing Consultant, Hifi advises on how the brand is positioned and introduced, then carries that plan through every channel. The engagement covers:"},
      {"type": "list", "items": ["Brand and launch strategy: how Keshveda Ayurvedic is positioned, introduced and talked about.", "Social media: content, reels and daily engagement on the brand's pages.", "Targeted campaigns: Facebook and Instagram advertising aimed at the right audience.", "Brand website: a professional, mobile-friendly home for the brand.", "Monthly reporting: clear performance reports, so every decision is based on results.", "Profile set-up: the brand's social profiles created and made ready for launch."]},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000063_hifi-keshveda-ayurvedic-mou-signing-carousel-3.jpg", "width": 1080, "height": 1350, "alt": "Two teams, one launch: brand and launch strategy, social media, targeted campaigns, brand website, monthly reporting and profile set-up"}, {"src": "/site/uploads/1797000064_hifi-keshveda-ayurvedic-mou-signing-carousel-4.jpg", "width": 1080, "height": 1350, "alt": "Thank you for your trust: the Hifi and Sardar Ji Indian Cosmetics teams after the MOU signing"}]},
      {"type": "heading", "text": "Two Teams, One Launch"},
      {"type": "paragraph", "text": "A launch works best when the people who make the range and the people who take it to market plan together. Sardar Ji Indian Cosmetics brings the brand and its knowledge of the range. Hifi brings strategy, creative work and campaign management. The MOU puts both under one plan."},
      {"type": "paragraph", "text": "Thank you to the Sardar Ji Indian Cosmetics team for your trust. We are proud to stand with you, and we look forward to the journey ahead with Keshveda Ayurvedic."},
      {"type": "paragraph", "text": "Launching a brand? Talk to Hifi Marketing and Technologies."},
    ],
  },
  {
    id: 15,
    slug: "15",
    title: "Hifi Team Asia Meets Eiffel Industries on the Future of EV Mobility in Pakistan",
    date: "2027-01-01",
    description: "Hifi Team Asia met Mr. Salman Tanveer, Director, Eiffel Industries, on EV mobility in Pakistan: resources, the PAVE scheme, EV policy and coming projects.",
    keywords: ["Eiffel Industries", "EV mobility Pakistan", "PAVE scheme", "electric vehicles Pakistan", "National Electric Vehicle Policy 2025-30", "electric bikes Pakistan", "Hifi Marketing & Technologies"],
    cover: {"src": "/site/uploads/1797000050_hifi-eiffel-industries-ev-mobility-pakistan-cover.jpg", "width": 1600, "height": 900, "alt": "Hifi Team Asia meets Eiffel Industries: Mr. Salman Tanveer, Director, Eiffel Industries, in the meeting on EV mobility in Pakistan"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000050_hifi-eiffel-industries-ev-mobility-pakistan-cover.jpg", "width": 1600, "height": 900, "alt": "Hifi Team Asia meets Eiffel Industries: Mr. Salman Tanveer, Director, Eiffel Industries, in the meeting on EV mobility in Pakistan"},
      {"type": "paragraph", "text": "Pakistan’s roads are starting to go electric, and the companies building that shift need more than factories. They need dealers who can sell, riders who trust the product and systems that keep every sale on track. That was the backdrop when Hifi Team Asia sat down with Mr. Salman Tanveer, Director, Eiffel Industries, for a working session on EV mobility in Pakistan."},
      {"type": "paragraph", "text": "The meeting was hosted by Engr. Asad B Zaman, CMO - Asia, and Umair Qayyum, COO - Asia, and joined by Basit Munir, CEO, YADEA (Flex Electric Bikes), alongside members of the Hifi team."},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000051_hifi-eiffel-industries-ev-carousel-1.jpg", "width": 1080, "height": 1350, "alt": "Hifi Team Asia meets Eiffel Industries: Mr. Salman Tanveer, Director, Eiffel Industries"}, {"src": "/site/uploads/1797000052_hifi-eiffel-industries-ev-carousel-2.jpg", "width": 1080, "height": 1350, "alt": "Engr. Asad B Zaman, CMO - Asia, arriving for the meeting with Eiffel Industries"}]},
      {"type": "heading", "text": "What Was on the Table"},
      {"type": "paragraph", "text": "The discussion covered four areas that will shape Pakistan’s EV market over the next few years:"},
      {"type": "list", "items": ["Resources and local manufacturing: what it takes to build and assemble electric two- and three-wheelers in Pakistan, and how local supply chains can scale.", "The PAVE scheme: how the federal subsidy is reaching buyers and makers.", "National EV policy: the targets and incentives set for 2025 to 2030.", "Coming projects: the new players and production lines entering the market."]},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000053_hifi-eiffel-industries-ev-carousel-3.jpg", "width": 1080, "height": 1350, "alt": "Hifi Team Asia and Mr. Salman Tanveer discussing EV mobility in Pakistan"}, {"src": "/site/uploads/1797000054_hifi-eiffel-industries-ev-carousel-4.jpg", "width": 1080, "height": 1350, "alt": "PAVE scheme: Rs80,000 off every electric bike"}]},
      {"type": "heading", "text": "The PAVE Scheme in Brief"},
      {"type": "paragraph", "text": "The Pakistan Accelerated Vehicle Electrification (PAVE) scheme is the federal programme that brings the price of electric vehicles within reach of everyday riders. It is run by the Engineering Development Board (EDB) under the Ministry of Industries and Production."},
      {"type": "list", "items": ["Rs80,000 per electric bike, paid directly to pre-qualified manufacturers, so buyers pay the net price after the subsidy.", "Electric rickshaws and loaders are also covered, with larger subsidies for three-wheelers.", "Phase I allocated 40,000 e-bikes and 1,000 e-rickshaws and loaders by e-balloting. Phase II, approved in May 2026 with Rs9 billion, targets 76,000 more e-bikes and 2,170 rickshaws and loaders.", "Buyers can self-finance or lease through participating banks, and federal employees can pay through interest-free payroll instalments."]},
      {"type": "paragraph", "text": "Demand has been strong. Bank processing has been the bottleneck, which makes clear, well-run sales and dealer operations even more important for makers who want their share."},
      {"type": "heading", "text": "Pakistan’s EV Policy, 2025 to 2030"},
      {"type": "paragraph", "text": "The National Electric Vehicle Policy 2025-30 sets the direction for the whole industry:"},
      {"type": "list", "items": ["30% of new vehicles sold electric by 2030.", "Around 2 billion litres of fuel saved a year, close to $1 billion in import savings, and 4.5 million tons less carbon.", "40 new EV charging stations on the motorways, plus battery swapping, vehicle-to-grid plans and charging points in new building codes.", "Customs duty and sales tax relief on EV parts, with more than 90% of two- and three-wheeler parts already made locally."]},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000055_hifi-eiffel-industries-ev-carousel-5.jpg", "width": 1080, "height": 1350, "alt": "National EV Policy 2025-30: 30% of new vehicles electric by 2030"}, {"src": "/site/uploads/1797000056_hifi-eiffel-industries-ev-carousel-6.jpg", "width": 1080, "height": 1350, "alt": "Coming projects in Pakistan's EV market: new makers, new capacity"}]},
      {"type": "heading", "text": "What’s Coming Next"},
      {"type": "paragraph", "text": "The market is filling up fast. Millat and Air Link have launched electric bike lines in late 2026, BYD is setting up assembly in Karachi, and more local makers are preparing their own EVs. For manufacturers like Eiffel Industries, the opportunity is large, and so is the competition for dealers, riders and attention."},
      {"type": "heading", "text": "Where Hifi Fits In"},
      {"type": "paragraph", "text": "Hifi Marketing & Technologies works with EV and automobile brands on both sides of growth:"},
      {"type": "list", "items": ["Marketing: launch campaigns, content and performance advertising that reach riders across Pakistan.", "Technology: Velocity ERP, our dealer management Solution for the automobile sector, which keeps dealer networks, stock and sales connected."]},
      {"type": "gallery", "images": [{"src": "/site/uploads/1797000057_hifi-eiffel-industries-ev-carousel-7.jpg", "width": 1080, "height": 1350, "alt": "Hifi's role: marketing and technology for EV makers"}, {"src": "/site/uploads/1797000058_hifi-eiffel-industries-ev-carousel-8.jpg", "width": 1080, "height": 1350, "alt": "Driving Pakistan's EV shift, together: thank you, Mr. Salman Tanveer and Eiffel Industries"}]},
      {"type": "paragraph", "text": "We left the meeting with a shared view: Pakistan’s EV shift will be won by the companies that pair good products with strong dealer networks and clear communication with riders."},
      {"type": "paragraph", "text": "Thank you, Mr. Salman Tanveer and the Eiffel Industries team, for an insightful conversation. We look forward to working together on Pakistan’s electric future."},
      {"type": "paragraph", "text": "Want to grow your EV or automobile brand in Pakistan? Talk to Hifi Marketing & Technologies."},
    ],
  },
  {
    id: 9,
    slug: "9",
    title: "Campusly Is Live on Google Play: The Complete School Management Solution by Hifi",
    date: "2026-12-09",
    description: "Campusly, the school management Solution by Hifi Marketing & Technologies, is now live on Google Play: attendance, fees, exams and a parent app in one place.",
    keywords: ["Campusly", "Campusly app", "school management system Pakistan", "school management app", "school fee management", "parent app for schools", "online attendance app", "Google Play app launch", "Hifi Marketing & Technologies"],
    cover: { src: "/site/uploads/1796900010_campusly-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "Campusly is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
    blocks: [
      { type: "image", src: "/site/uploads/1796900010_campusly-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "Campusly is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
      { type: "paragraph", text: "Another launch, another success. Campusly, the school management Solution designed and built by Hifi Marketing & Technologies, is now live on Google Play. Schools can now run attendance, fees, exams, homework, timetables and parent communication from one app, connected to the Campusly web platform at campusly.co." },
      { type: "store", store: "google-play", href: "https://play.google.com/store/apps/details?id=co.campusly.school", label: "Get Campusly on Google Play" },
      { type: "heading", text: "One Solution for the Whole School" },
      { type: "paragraph", text: "Campusly gives school owners and principals the whole school on one screen: students, staff, collections and what needs attention today. It runs one campus or many, each with its own classes, staff and fees, and Ilmi, the built-in AI assistant, gives leadership a morning briefing in English or Urdu." },
      { type: "heading", text: "Built for How Schools Really Work" },
      { type: "list", items: [
        "Attendance in seconds on any phone, even when the internet is down: it sends itself when the connection is back.",
        "Attendance by face on the teacher's phone, with no picture saved, and biometric machines for staff.",
        "Fee challans, fee collection and receipts, with today's collections, outstanding dues and the day's cash close.",
        "Expenses, payroll and payslips in the same place.",
        "Marks entry, report cards, bubble-sheet and written-answer marking from a photo, question papers and online tests.",
        "Clash-free timetables, cover for absent teachers and a homework diary.",
        "AI help with remarks, lesson plans and test questions.",
      ] },
      { type: "heading", text: "A Parent App That Keeps Every Family Informed" },
      { type: "paragraph", text: "Parents see each child's attendance, homework, results and fees. They can report an absence, raise a concern or message a teacher, listen to notices and results read aloud in Urdu, and follow the school van live during a trip. Parents join with a code from their school, and each family sees only its own children." },
      { type: "gallery", images: [
        { src: "/site/uploads/1796900011_campusly-launch-square-hifi.jpg", width: 1080, height: 1080, alt: "Campusly launch: attendance even offline, fees and challans, exams and report cards, timetables and homework" },
        { src: "/site/uploads/1796900012_campusly-launch-story-hifi.jpg", width: 1080, height: 1920, alt: "Campusly is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
      ] },
      { type: "heading", text: "Watch the Launch" },
      { type: "video", src: "/site/uploads/1796900013_campusly-launch-reel.mp4", poster: "/site/uploads/1796900013_campusly-launch-reel-poster.jpg", width: 1080, height: 1920, title: "Campusly launch video: Campusly is now live on Google Play", captions: "/site/uploads/1796900013_campusly-launch-reel.vtt" },
      { type: "heading", text: "Private by Design" },
      { type: "paragraph", text: "Campusly carries no ads and never sells data. Each school sees only its own records, staff sign in with the email their school added, and parents see only their own children." },
      { type: "heading", text: "Bring Campusly to Your School" },
      { type: "paragraph", text: "Campusly is designed, built and supported by Hifi Marketing & Technologies. To bring it to your school, request a demo at campusly.co or get in touch with our team. Have a different Solution in mind? We will take it from first workshop to a live launch." },
    ],
  },
  {
    id: 8,
    slug: "8",
    title: "Agentify ERP Is Live on Google Play: Real Estate CRM and ERP in Your Pocket, by Hifi",
    date: "2026-12-09",
    description: "Agentify ERP, the real estate CRM and ERP Solution by Hifi Marketing & Technologies, is now live on Google Play for agencies, developers and builders.",
    keywords: ["Agentify ERP", "Agentify ERP app", "real estate CRM", "real estate ERP", "real estate CRM Pakistan", "property management app", "instalment management software", "Google Play app launch", "Hifi Marketing & Technologies"],
    cover: { src: "/site/uploads/1796900000_agentify-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "Agentify ERP is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
    blocks: [
      { type: "image", src: "/site/uploads/1796900000_agentify-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "Agentify ERP is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
      { type: "paragraph", text: "Another launch, another success. Agentify ERP, the real estate Solution designed and built by Hifi Marketing & Technologies, is now live on Google Play. Real estate agencies, developers and builders can now run leads, deals, properties, projects, payments, accounts and their team from one app, in sync with the Agentify ERP web platform at agentifyerp.co." },
      { type: "store", store: "google-play", href: "https://play.google.com/store/apps/details?id=co.agentifyerp.app", label: "Get Agentify ERP on Google Play" },
      { type: "heading", text: "Real Estate CRM, With the ERP Behind It" },
      { type: "paragraph", text: "Most real estate teams juggle a CRM, spreadsheets, an accounting package and chat groups. Agentify ERP brings them together: the front office works leads and closes deals, while the back office runs inventory, instalments, rent, accounts and payroll on the same records. Every company gets its own workspace, and roles and permissions make sure each person sees only their own work." },
      { type: "heading", text: "What Teams Can Do From the App" },
      { type: "list", items: [
        "Work every lead in one list, with smart lists such as Follow-up Today and Hot Leads, and track every call and message.",
        "Move deals through the sales pipeline, and call or WhatsApp the buyer in one tap.",
        "Book appointments and property visits with check-in and check-out.",
        "See property inventory as available, reserved or sold, and housing projects on a plot map with each plot's status and balance.",
        "Issue allotment letters, agreements and documents for every sale.",
        "Follow instalment plans with overdue and due-this-week lists, and collect rent with leases, a rent ledger and reminders.",
        "Keep accounts, commissions, attendance, leave and payroll in the same system.",
        "Run construction with estimates, materials, purchase orders, subcontracts, tenders and bids.",
      ] },
      { type: "heading", text: "Ask, the Built-In Assistant" },
      { type: "paragraph", text: "Ask, the assistant built into Agentify ERP, answers how to do anything in the app and can fill in a form on the user's behalf, so new team members are productive from their first day." },
      { type: "gallery", images: [
        { src: "/site/uploads/1796900001_agentify-launch-square-hifi.jpg", width: 1080, height: 1080, alt: "Agentify ERP launch: leads and sales pipeline, properties and plot maps, instalments and rent, accounts and commissions" },
        { src: "/site/uploads/1796900002_agentify-launch-story-hifi.jpg", width: 1080, height: 1920, alt: "Agentify ERP is now live on Google Play, a Solution by Hifi Marketing and Technologies" },
      ] },
      { type: "heading", text: "Watch the Launch" },
      { type: "video", src: "/site/uploads/1796900003_agentify-launch-reel.mp4", poster: "/site/uploads/1796900003_agentify-launch-reel-poster.jpg", width: 1080, height: 1920, title: "Agentify ERP launch video: Agentify ERP is now live on Google Play", captions: "/site/uploads/1796900003_agentify-launch-reel.vtt" },
      { type: "heading", text: "Built for Your Country, Private by Design" },
      { type: "paragraph", text: "Agentify ERP supports local currency, ID types, tax and wording for Pakistan, the United States, the United Kingdom, the United Arab Emirates and Canada. Each company's data is kept in its own separate database, and location, camera and microphone are used only when the user starts an action that needs them. Field staff share their location only after they accept their company's notice and choose to share." },
      { type: "heading", text: "Start With Agentify ERP" },
      { type: "paragraph", text: "Agentify ERP is designed, built and supported by Hifi Marketing & Technologies. Teams sign in with their company's Agentify ERP workspace; new agencies, developers and builders can get started at agentifyerp.co or talk to our team. Have a different Solution in mind? We will take it from first workshop to a live launch." },
    ],
  },
  {
    id: 10,
    slug: "10",
    title: "Hifi Marketing & Invisions Launch Joint Venture Under Parker Technologies",
    date: "2026-12-09",
    description: "Hifi Marketing & Technologies and Invisions Pvt Ltd form a joint venture under Parker Technologies to build practical technology for the US, UK and Asia.",
    keywords: ["Hifi Marketing & Technologies", "Invisions Pvt Ltd", "Parker Technologies", "technology joint venture", "LMS for schools", "clinic management system", "ICAP financial management system", "real estate marketplace"],
    cover: {"src": "/site/uploads/1797000000_hifi-invisions-joint-venture-parker-technologies-1.jpg", "width": 1275, "height": 1280, "alt": "Hifi Marketing & Technologies and Invisions leadership signing the Parker Technologies joint venture agreement"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000000_hifi-invisions-joint-venture-parker-technologies-1.jpg", "width": 1275, "height": 1280, "alt": "Hifi Marketing & Technologies and Invisions leadership signing the Parker Technologies joint venture agreement"},
      {"type": "paragraph", "text": "Technology continues to transform the way businesses, communities, and organizations operate. From digital marketplaces and education platforms to healthcare management and financial systems, practical technology solutions are becoming increasingly important across industries."},
      {"type": "paragraph", "text": "In an important step toward developing such solutions, Hifi Marketing & Technologies has officially teamed up with Invisions Pvt Ltd through a new joint venture under Parker Technologies. The partnership brings together teams with a shared focus on developing practical technology solutions for businesses, institutions, and communities across the United States, United Kingdom, and Asia."},
      {"type": "paragraph", "text": "The new collaboration is designed to focus on technology that addresses real-world needs rather than simply creating software for the sake of innovation. Its areas of interest include real estate and commerce, education, healthcare, and financial management."},
      {"type": "heading", "text": "A New Chapter for Hifi Marketing & Technologies and Invisions"},
      {"type": "paragraph", "text": "The joint venture represents a collaborative approach to technology development, bringing Hifi Marketing & Technologies and Invisions Pvt Ltd together under the Parker Technologies structure."},
      {"type": "paragraph", "text": "The partnership aims to combine business understanding, technology development, and practical digital solutions to address challenges faced by organizations and communities."},
      {"type": "paragraph", "text": "Rather than focusing on a single industry, the collaboration is exploring several sectors where technology can improve everyday processes. These include online commerce, education management, healthcare administration, and financial management."},
      {"type": "paragraph", "text": "With operations and ambitions spanning the US, UK, and Asia, the partnership also reflects a broader approach to developing technology solutions that can serve different markets and communities."},
      {"type": "heading", "text": "Building Better Real Estate and Commerce Platforms"},
      {"type": "paragraph", "text": "Real estate and online commerce are among the key areas identified for the joint venture."},
      {"type": "paragraph", "text": "Digital marketplaces have changed how buyers and sellers discover products, services, and opportunities. However, businesses still require platforms that are straightforward, reliable, and designed around the needs of their users."},
      {"type": "paragraph", "text": "Through its focus on real estate and commerce, the joint venture aims to explore the development of online marketplaces for buyers and sellers."},
      {"type": "paragraph", "text": "Such platforms can help bring different participants of a marketplace together in one digital environment. For businesses, this can create new opportunities to present their products and services online. For customers, well-designed digital marketplaces can make the process of discovering and comparing opportunities more convenient."},
      {"type": "paragraph", "text": "The partnership’s focus in this area demonstrates its broader objective of developing technology with practical applications for everyday users."},
      {"type": "heading", "text": "Advancing Education Through Technology"},
      {"type": "paragraph", "text": "Education is another major area of focus for the collaboration."},
      {"type": "paragraph", "text": "Schools and educational organizations increasingly rely on digital systems to manage students, learning activities, communication, and administrative processes. A well-designed Learning Management System (LMS) can help institutions organize educational information and make learning resources easier to manage."},
      {"type": "paragraph", "text": "As part of the joint venture’s technology focus, Hifi Marketing & Technologies and Invisions are looking toward straightforward LMS and student management tools for schools."},
      {"type": "paragraph", "text": "The emphasis on straightforward technology is particularly important. Educational software needs to be accessible to teachers, administrators, students, and other users with different levels of technical experience."},
      {"type": "paragraph", "text": "By developing practical education technology, the partnership aims to contribute to digital tools that can simplify day-to-day school management and support more organized educational environments."},
      {"type": "image", "src": "/site/uploads/1797000001_hifi-invisions-joint-venture-parker-technologies-2.jpg", "width": 1280, "height": 853, "alt": "Hifi Marketing & Technologies and Invisions teams presenting the signed joint venture agreement"},
      {"type": "heading", "text": "Developing Practical Healthcare Technology"},
      {"type": "paragraph", "text": "Healthcare is another sector where digital transformation can have a direct impact on organizations and their users."},
      {"type": "paragraph", "text": "Clinics and healthcare providers manage significant amounts of information and coordinate various day-to-day activities involving patients and healthcare staff. Technology can support these processes by providing systems designed to make information management and administrative workflows more organized."},
      {"type": "paragraph", "text": "The new joint venture is exploring health management systems for clinics and patients as part of its broader technology development goals."},
      {"type": "paragraph", "text": "The objective is not simply to introduce another digital platform, but to explore practical systems that can support everyday healthcare management. Solutions in this area could help organizations improve how they manage information and interact with patients, depending on their specific requirements."},
      {"type": "heading", "text": "Financial Management Built Around ICAP Requirements"},
      {"type": "paragraph", "text": "Financial management is also included among the partnership’s core technology areas."},
      {"type": "paragraph", "text": "Businesses and organizations require financial systems that can support their management and reporting requirements while taking relevant standards and regulations into consideration."},
      {"type": "paragraph", "text": "According to the partnership announcement, the joint venture is working toward launching a financial management system specifically built for ICAP requirements."},
      {"type": "paragraph", "text": "This represents another example of the partnership’s approach: developing technology around specific professional and organizational needs."},
      {"type": "paragraph", "text": "A specialized financial management solution can potentially help organizations manage financial processes in a more structured digital environment. The focus on ICAP requirements also highlights the importance of developing solutions with the intended users and applicable requirements in mind."},
      {"type": "heading", "text": "Technology With a Focus on Real-World Impact"},
      {"type": "paragraph", "text": "One of the key themes behind the joint venture is the focus on practical technology."},
      {"type": "paragraph", "text": "Technology development is not only about software, applications, or digital platforms. The real value of technology comes from how effectively it solves problems for people and organizations."},
      {"type": "paragraph", "text": "The collaboration between Hifi Marketing & Technologies and Invisions is positioned around this principle. The partnership aims to work on solutions that can be applied to everyday challenges across different sectors."},
      {"type": "paragraph", "text": "From helping buyers and sellers connect through digital marketplaces to supporting schools, clinics, and financial organizations, the planned areas of development cover several important parts of modern society."},
      {"type": "paragraph", "text": "This sector-focused approach can also allow the teams to understand the specific requirements of different users before developing solutions for them."},
      {"type": "image", "src": "/site/uploads/1797000002_hifi-invisions-joint-venture-parker-technologies-3.jpg", "width": 1274, "height": 1280, "alt": "Hifi Marketing & Technologies and Invisions leaders at the joint venture signing"},
      {"type": "heading", "text": "Creating Jobs and Supporting Local Partnerships"},
      {"type": "paragraph", "text": "Beyond software development, the partnership also highlights a broader objective: creating real jobs, building strong local partnerships, and supporting economic growth in the regions where the teams operate."},
      {"type": "paragraph", "text": "Technology companies can contribute to economic development not only through digital products but also by creating employment opportunities and working with local businesses and professionals."},
      {"type": "paragraph", "text": "Building partnerships at the local level can help technology initiatives understand regional requirements and develop stronger connections within the markets they serve."},
      {"type": "paragraph", "text": "For Hifi Marketing & Technologies and Invisions, this wider vision adds another dimension to the joint venture. The goal is not limited to developing technology products; it also involves building relationships and opportunities around those products."},
      {"type": "heading", "text": "Opportunities Across the US, UK, and Asia"},
      {"type": "paragraph", "text": "The partnership is focused on teams and communities across the US, UK, and Asia, providing a broad geographical scope for its technology initiatives."},
      {"type": "paragraph", "text": "Each market has different business environments, customer expectations, and organizational requirements. Developing solutions for multiple regions therefore requires an understanding of the different needs of businesses and communities."},
      {"type": "paragraph", "text": "The joint venture provides an opportunity to work across these markets while focusing on common areas such as commerce, education, healthcare, and finance."},
      {"type": "paragraph", "text": "As the partnership develops, its ability to combine technology with local market knowledge could be an important part of delivering practical digital solutions."},
      {"type": "heading", "text": "Looking Ahead"},
      {"type": "paragraph", "text": "The launch of the Hifi Marketing & Technologies and Invisions joint venture under Parker Technologies marks a new phase of collaboration focused on technology development and practical digital solutions."},
      {"type": "paragraph", "text": "With real estate and commerce, education, healthcare, and finance identified as key areas, the partnership has a broad platform from which to develop future projects."},
      {"type": "paragraph", "text": "Its focus on practical systems, local partnerships, employment opportunities, and economic growth also demonstrates a wider vision beyond software development alone."},
      {"type": "paragraph", "text": "As technology continues to influence businesses and communities around the world, collaborations such as this can create opportunities to develop solutions around specific industry needs."},
      {"type": "paragraph", "text": "For Hifi Marketing & Technologies and Invisions Pvt Ltd, this joint venture represents the beginning of a collaborative journey focused on building technology solutions designed for real-world applications across the US, UK, and Asia."},
      {"type": "heading", "text": "Conclusion"},
      {"type": "paragraph", "text": "The Hifi Marketing and Invisions joint venture under Parker Technologies brings together a shared vision of developing practical technology solutions across multiple industries."},
      {"type": "paragraph", "text": "From digital marketplaces and education management systems to healthcare technology and financial management solutions, the partnership is exploring areas where technology can support organizations and communities."},
      {"type": "paragraph", "text": "At the same time, its focus on jobs, local partnerships, and economic growth gives the initiative a broader purpose. As the teams continue working together, the joint venture has the opportunity to develop digital solutions that respond to specific business and community needs."},
      {"type": "paragraph", "text": "The partnership marks an important step for Hifi Marketing & Technologies and Invisions Pvt Ltd as they work toward building practical technology solutions and expanding their collaborative presence across international markets."},
    ],
  },
  {
    id: 11,
    slug: "11",
    title: "Hifi Marketing and Technologies Signs MoU with Hopeful Welfare Foundation (UK) to Launch HWF Academy LMS",
    date: "2026-12-09",
    description: "Hifi Marketing and Technologies and Hopeful Welfare Foundation UK sign an MoU for HWF Academy LMS, a STEM learning platform with international certifications.",
    keywords: ["Hopeful Welfare Foundation", "HWF Academy LMS", "STEM education Pakistan", "learning management system", "international certification", "teacher training", "Hifi Marketing & Technologies"],
    cover: {"src": "/site/uploads/1797000010_hifi-hopeful-welfare-foundation-hwf-academy-lms-mou-1.jpg", "width": 1282, "height": 914, "alt": "Hopeful Welfare Foundation and Hifi Marketing and Technologies signing the MoU for HWF Academy LMS"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000010_hifi-hopeful-welfare-foundation-hwf-academy-lms-mou-1.jpg", "width": 1282, "height": 914, "alt": "Hopeful Welfare Foundation and Hifi Marketing and Technologies signing the MoU for HWF Academy LMS"},
      {"type": "heading", "text": "A New Chapter in Global STEM Learning"},
      {"type": "paragraph", "text": "Hifi Marketing and Technologies has officially signed a Memorandum of Understanding (MoU) with Hopeful Welfare Foundation UK, marking the launch of the HWF Academy LMS: Pakistan's first comprehensive STEM-focused learning platform offering international certifications from UK-certified institutions alongside practical, hands-on training."},
      {"type": "heading", "text": "A Platform Built for Scale"},
      {"type": "paragraph", "text": "The HWF Academy LMS isn't a small pilot project. It's designed as a nationwide digital learning infrastructure, one that brings globally recognized STEM education directly to Pakistani classrooms, combining structured curriculum with certifications that carry international credibility. For a country where access to quality STEM resources has historically been concentrated in a handful of cities and institutions, a platform like this represents a meaningful shift toward accessibility at scale."},
      {"type": "heading", "text": "What the Partnership Aims to Deliver"},
      {"type": "paragraph", "text": "The HWF Academy LMS has been built around a clear and ambitious goal: to empower 100,000 students and 5,000 teachers across Pakistan with international certifications and modern digital learning tools. That means:"},
      {"type": "list", "items": ["A structured, UK-certified STEM curriculum accessible through a digital learning management system", "Practical, skills-based training not just theoretical coursework", "Teacher training and certification, ensuring the platform's impact extends beyond students to the educators shaping them", "A scalable model designed to reach communities that have historically had limited access to quality STEM education"]},
      {"type": "image", "src": "/site/uploads/1797000011_hifi-hopeful-welfare-foundation-hwf-academy-lms-mou-2.jpg", "width": 1280, "height": 916, "alt": "Hopeful Welfare Foundation and Hifi Marketing and Technologies exchanging the signed MoU"},
      {"type": "heading", "text": "Why This MoU Matters"},
      {"type": "paragraph", "text": "Hopeful Welfare Foundation, a UK-registered charitable organization focused on relieving poverty and expanding access to education and essential services in Pakistan, brings a mission-driven foundation to this partnership. Hifi Marketing and Technologies brings the digital infrastructure, strategic execution, and platform-building expertise needed to turn that mission into a functioning, scalable learning system."},
      {"type": "paragraph", "text": "Together, the two organizations are positioning the HWF Academy LMS as more than an education initiative; it's a long-term investment in Pakistan's digital and academic future, built on the idea that quality STEM education and internationally recognized certification shouldn't be limited by geography or economic background."},
      {"type": "heading", "text": "Looking Ahead"},
      {"type": "paragraph", "text": "As the launch approaches, both teams are now focused on the operational rollout, onboarding students and teachers, finalizing curriculum delivery, and ensuring the platform is ready to deliver on its scale from day one."},
      {"type": "paragraph", "text": "This MoU represents the starting point of a partnership built around three words that define its purpose: Education. Innovation. Transformation."},
    ],
  },
  {
    id: 12,
    slug: "12",
    title: "Hifi and Yadea Pakistan: Powering the Future of Electric Mobility",
    date: "2026-12-09",
    description: "Hifi Marketing & Technologies hosted Yadea Pakistan at its Islamabad regional headquarters to plan B2B and B2C growth for electric mobility in Pakistan.",
    keywords: ["Yadea Pakistan", "electric mobility Pakistan", "electric bikes Pakistan", "B2B and B2C marketing strategy", "Hifi Marketing & Technologies", "Islamabad"],
    cover: {"src": "/site/uploads/1797000020_hifi-yadea-pakistan-strategic-session-electric-mobility-1.jpg", "width": 1280, "height": 1272, "alt": "Hifi Marketing & Technologies and Yadea Pakistan teams in the strategic session at Hifi's Islamabad regional headquarters"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000020_hifi-yadea-pakistan-strategic-session-electric-mobility-1.jpg", "width": 1280, "height": 1272, "alt": "Hifi Marketing & Technologies and Yadea Pakistan teams in the strategic session at Hifi's Islamabad regional headquarters"},
      {"type": "paragraph", "text": "Pakistan’s electric mobility landscape is entering an important phase, with businesses and consumers increasingly looking toward smarter, greener, and more accessible transportation solutions. As the demand for electric mobility continues to grow, strategic collaboration between industry leaders can play an important role in shaping the future of the market."},
      {"type": "paragraph", "text": "In line with this vision, Hifi Marketing & Technologies recently held a productive strategic session with Yadea Pakistan at Hifi’s Islamabad Regional Headquarters. The meeting brought together key representatives to discuss new opportunities, strengthen market presence, and develop strategies for expanding electric mobility across Pakistan."},
      {"type": "heading", "text": "A Strategic Session with Yadea Pakistan"},
      {"type": "paragraph", "text": "The session featured Mr. Alton, Director of Marketing at Yadea Pakistan, and focused on developing practical strategies for the next phase of Yadea’s growth in the Pakistani market."},
      {"type": "paragraph", "text": "Rather than focusing solely on short-term objectives, the discussion explored a broader approach to building a stronger electric mobility ecosystem. Both teams discussed how effective marketing, market expansion, and stronger business partnerships can contribute to greater awareness and adoption of electric mobility in Pakistan."},
      {"type": "paragraph", "text": "The session reflects Hifi’s commitment to working with industry leaders to create meaningful opportunities in Pakistan’s rapidly developing electric vehicle market."},
      {"type": "image", "src": "/site/uploads/1797000021_hifi-yadea-pakistan-strategic-session-electric-mobility-2.jpg", "width": 1274, "height": 1280, "alt": "Yadea Pakistan representatives reviewing materials during the strategic session with Hifi"},
      {"type": "heading", "text": "Strengthening B2B and B2C Strategies"},
      {"type": "paragraph", "text": "One of the key areas discussed during the meeting was the development of B2B and B2C strategies for Yadea Pakistan."},
      {"type": "paragraph", "text": "A strong B2B approach can help create opportunities through business partnerships, corporate collaborations, fleet solutions, and other commercial applications of electric mobility. At the same time, B2C strategies can help connect Yadea’s products with individual consumers through stronger brand communication, customer engagement, and market awareness."},
      {"type": "paragraph", "text": "By bringing both approaches together, Hifi and Yadea aim to explore a more comprehensive path toward expanding the reach of electric mobility in Pakistan."},
      {"type": "image", "src": "/site/uploads/1797000022_hifi-yadea-pakistan-strategic-session-electric-mobility-3.jpg", "width": 1280, "height": 1278, "alt": "The boardroom at Hifi's Islamabad regional headquarters during the Yadea Pakistan session"},
      {"type": "heading", "text": "Expanding Yadea’s Market Reach"},
      {"type": "paragraph", "text": "Market expansion was another important focus of the strategic discussion."},
      {"type": "paragraph", "text": "As electric mobility becomes increasingly relevant to Pakistani consumers, there is an opportunity to introduce electric transportation solutions to a wider audience. Reaching new customer segments and strengthening market visibility can help create greater awareness around the benefits and possibilities of electric mobility."},
      {"type": "paragraph", "text": "The collaboration between Hifi and Yadea is focused on exploring these opportunities while building a stronger presence for electric mobility across the country."},
      {"type": "image", "src": "/site/uploads/1797000023_hifi-yadea-pakistan-strategic-session-electric-mobility-4.jpg", "width": 1280, "height": 1272, "alt": "Hifi presenting growth strategy to Yadea Pakistan on screen"},
      {"type": "heading", "text": "Building a Stronger Brand Presence"},
      {"type": "paragraph", "text": "For a developing market such as electric mobility, brand awareness and consumer trust are essential."},
      {"type": "paragraph", "text": "The strategic session also highlighted the importance of strengthening Yadea’s presence in Pakistan through focused marketing and communication strategies. Building a recognizable and trusted brand can help consumers better understand electric mobility and its potential as an alternative transportation solution."},
      {"type": "paragraph", "text": "Hifi Marketing & Technologies brings its marketing and strategic expertise to this collaboration, while Yadea contributes its presence in the electric mobility sector. Together, the two organizations are working toward creating a stronger connection between electric mobility products and the Pakistani market."},
      {"type": "image", "src": "/site/uploads/1797000024_hifi-yadea-pakistan-strategic-session-electric-mobility-5.jpg", "width": 1280, "height": 1278, "alt": "Hifi and Yadea Pakistan teams around the boardroom table during the presentation"},
      {"type": "heading", "text": "A Shared Vision for Smarter and Greener Mobility"},
      {"type": "paragraph", "text": "At the heart of the discussion was a shared vision for smarter, greener, and more accessible mobility."},
      {"type": "paragraph", "text": "Electric mobility has the potential to become an increasingly important part of Pakistan’s transportation future. As awareness grows, collaborations between businesses, technology providers, marketers, and other industry stakeholders can help accelerate the transition toward more sustainable mobility solutions."},
      {"type": "paragraph", "text": "For Hifi and Yadea, the objective extends beyond promoting electric vehicles. It is also about contributing to a future where modern mobility solutions are more accessible to consumers and businesses across Pakistan."},
      {"type": "heading", "text": "Moving Toward the Future"},
      {"type": "paragraph", "text": "The strategic session between Hifi Marketing & Technologies and Yadea Pakistan marks another step toward building stronger opportunities within Pakistan’s electric mobility sector."},
      {"type": "paragraph", "text": "With discussions centered around B2B and B2C strategies, market expansion, brand presence, and wider adoption, both organizations are looking toward new ways to strengthen Yadea’s position in the evolving Pakistani market."},
      {"type": "paragraph", "text": "As the electric mobility industry continues to develop, strategic partnerships such as this can help create new possibilities for businesses and consumers alike."},
      {"type": "paragraph", "text": "Hifi and Yadea Pakistan are moving forward with a shared vision: smarter, greener, and more accessible mobility for the future."},
    ],
  },
  {
    id: 13,
    slug: "13",
    title: "Hifi Marketing Announces Strategic Partnership with AKIN Foods",
    date: "2026-12-09",
    description: "Hifi Marketing & Technologies partners with AKIN Foods, Pakistan's first soy milk production company, to build awareness of soy milk and sustainable living.",
    keywords: ["AKIN Foods", "Nice Soy Milk", "soy milk Pakistan", "cold pressed oil", "plant-based milk", "Hifi Marketing & Technologies", "brand partnership"],
    cover: {"src": "/site/uploads/1797000030_hifi-akin-foods-strategic-partnership-soy-milk-1.jpg", "width": 1280, "height": 1274, "alt": "AKIN Foods and Hifi Marketing & Technologies teams at the partnership signing"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000030_hifi-akin-foods-strategic-partnership-soy-milk-1.jpg", "width": 1280, "height": 1274, "alt": "AKIN Foods and Hifi Marketing & Technologies teams at the partnership signing"},
      {"type": "paragraph", "text": "Hifi Marketing & Technologies is proud to announce its strategic partnership with AKIN Foods Nice Soy Milk & Cold Pressed Oil, Pakistan's first and only soy milk production company. This collaboration marks an exciting new chapter for both organizations as they join forces to bring healthier, more sustainable choices to Pakistani households."},
      {"type": "heading", "text": "A Mission to Revolutionize Milk Consumption in Pakistan"},
      {"type": "paragraph", "text": "Together, Hifi Marketing and AKIN Foods are on a mission to revolutionize the way Pakistan consumes milk. As a pioneer in soy milk production, AKIN Foods offers a plant-based alternative that aligns with growing global trends toward healthier, more sustainable dietary choices. With Hifi's marketing expertise now behind the brand, the goal is to create widespread awareness about the benefits of soy milk and to promote sustainable living across the country."},
      {"type": "heading", "text": "What's Coming Next"},
      {"type": "paragraph", "text": "This partnership isn't just about signing an agreement, it's about action. Audiences can look forward to innovative campaigns, engaging content, and impactful initiatives designed to inspire real change in how people think about their everyday choices. From educating consumers on the nutritional and environmental benefits of soy milk to building a stronger brand presence in the market, Hifi and AKIN Foods are committed to making an impact that goes beyond traditional marketing."},
      {"type": "image", "src": "/site/uploads/1797000031_hifi-akin-foods-strategic-partnership-soy-milk-2.jpg", "width": 1280, "height": 1279, "alt": "AKIN Foods and Hifi Marketing & Technologies signing the strategic partnership"},
      {"type": "heading", "text": "Building a Healthier, More Sustainable Future"},
      {"type": "paragraph", "text": "At the heart of this collaboration lies a shared vision: to create a healthier, more sustainable future for Pakistan. As fuel and food costs rise and environmental awareness grows, plant-based alternatives like soy milk offer a timely and meaningful solution. By combining AKIN Foods' innovative product with Hifi Marketing's strategic outreach, this partnership aims to make sustainable living more accessible to everyday Pakistanis."},
      {"type": "image", "src": "/site/uploads/1797000032_hifi-akin-foods-strategic-partnership-soy-milk-3.jpg", "width": 1276, "height": 1280, "alt": "AKIN Foods and Hifi Marketing & Technologies teams together after the partnership"},
      {"type": "heading", "text": "Looking Ahead"},
      {"type": "paragraph", "text": "As Hifi Marketing and AKIN Foods move forward together, this partnership represents more than a business collaboration; it's a shared commitment to positive change. With both organizations aligned on a common purpose, the coming months promise a wave of creative campaigns and community-focused initiatives that will help reshape how Pakistan thinks about milk consumption and sustainable living."},
    ],
  },
  {
    id: 7,
    slug: "7",
    title: "BizTrack Is Live on Google Play: A Complete Business Solution for UK Organisations, Built by Hifi",
    date: "2026-12-08",
    description: "Hifi Marketing & Technologies has launched the complete BizTrack Solution for Biztrack UK: the web platform plus a mobile app, now live on Google Play.",
    keywords: ["BizTrack", "BizTrack app", "Biztrack UK", "business management app UK", "CRM and POS app", "workshop and MOT software", "mobile app development", "Google Play app launch", "Hifi Marketing & Technologies"],
    cover: { src: "/site/uploads/1796800000_biztrack-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "BizTrack is now live on Google Play, developed and launched by Hifi Marketing and Technologies" },
    blocks: [
      { type: "image", src: "/site/uploads/1796800000_biztrack-live-on-google-play-hifi-cover.jpg", width: 1600, height: 900, alt: "BizTrack is now live on Google Play, developed and launched by Hifi Marketing and Technologies" },
      { type: "paragraph", text: "Another launch, another success. Hifi Marketing & Technologies has delivered the complete BizTrack Solution for our Client Biztrack UK, and the BizTrack mobile app is now live on Google Play. Organisations across the UK can now run their day from one connected system: the BizTrack web platform at biztrack.uk for the office, and the BizTrack app for the team on the move." },
      { type: "store", store: "google-play", href: "https://play.google.com/store/apps/details?id=uk.biztrack.app", label: "Get BizTrack on Google Play" },
      { type: "heading", text: "One Solution for the Whole Business" },
      { type: "paragraph", text: "BizTrack is an all-in-one business management Solution built for UK workshops, clinics, shops, agencies and charities. Instead of a separate tool for every department, each organisation gets its own private workspace with the modules it needs: contacts and leads, sales and point of sale, inventory, workshop and MOT jobs, clinic appointments, HR and attendance, projects and tasks, and banking." },
      { type: "paragraph", text: "BizTrack adapts to the type of business, so a garage sees job cards and vehicles while a clinic sees appointments and patient records. Every team member works from the same live data, and information is protected in transit with encryption." },
      { type: "heading", text: "The Mobile App: Business in Your Pocket" },
      { type: "paragraph", text: "The new BizTrack app brings the platform to Android phones and stays in sync with the web platform, so work started in the office can be finished on site and the other way around. From the app, teams can:" },
      { type: "list", items: [
        "Keep contacts, notes and follow-ups in one place and see the sales pipeline at a glance.",
        "Ring up sales, create invoices and track payments on the move.",
        "Check stock levels, add items and scan barcodes or QR codes with the phone camera.",
        "Manage workshop bookings, job cards, MOT work and vehicles.",
        "Handle clinic appointments and patient records.",
        "Record staff attendance and time through the employee portal.",
        "Assign tasks with due dates, and follow income, expenses and balances.",
        "Get instant notifications for new bookings, tasks and updates.",
      ] },
      { type: "gallery", images: [
        { src: "/site/uploads/1796800001_biztrack-launch-square-hifi.jpg", width: 1080, height: 1080, alt: "BizTrack launch: CRM and sales pipeline, POS and invoices, stock with barcode scan, workshop and MOT jobs" },
        { src: "/site/uploads/1796800002_biztrack-launch-story-hifi.jpg", width: 1080, height: 1920, alt: "BizTrack is now live on Google Play, developed and launched by Hifi Marketing and Technologies" },
      ] },
      { type: "heading", text: "Watch the Launch" },
      { type: "video", src: "/site/uploads/1796800003_biztrack-launch-reel.mp4", poster: "/site/uploads/1796800003_biztrack-launch-reel-poster.jpg", width: 1080, height: 1920, title: "BizTrack launch video: BizTrack is now live on Google Play", captions: "/site/uploads/1796800003_biztrack-launch-reel.vtt" },
      { type: "heading", text: "Designed, Built and Launched by Hifi" },
      { type: "paragraph", text: "Hifi Marketing & Technologies took BizTrack from idea to launch: Solution design, the web platform, the Android app, the secure sync between them, and the Google Play release. Our engineering team built each module around how UK small organisations actually work, then tested and published the app so Biztrack UK's own Clients can download it today." },
      { type: "paragraph", text: "BizTrack accounts are created by each business or organisation. Team members sign in with the email and password from their workspace administrator. Organisations new to BizTrack can start at biztrack.uk." },
      { type: "heading", text: "Have a Solution in Mind?" },
      { type: "paragraph", text: "BizTrack joins a growing list of Solutions that Hifi has designed, built and launched for Clients in Pakistan, the GCC, the UK and North America. If you have an idea for a business Solution, a web platform or a mobile app, our team will take it from first workshop to a live launch. Get in touch and let's build it together." },
    ],
  },
  {
    id: 6,
    slug: "6",
    title: "Road to No.1: Hifi Marketing Meets Yadea Pakistan in Lahore",
    date: "2026-12-05",
    description: "Hifi and Yadea Pakistan met at Yadea HQ in Lahore: 93.7M views in three months and the plan to make Yadea the No.1 electric two-wheeler brand in Pakistan.",
    keywords: ["Yadea Pakistan", "electric bikes Pakistan", "electric scooters Pakistan", "digital marketing agency Pakistan", "Hifi Marketing & Technologies", "Meta ads results", "Yadea Lahore"],
    cover: { src: "/site/uploads/1796540000_yadea-pakistan-hq-lahore-hifi-team.jpg", width: 1600, height: 1200, alt: "Hifi Marketing & Technologies and Yadea Pakistan teams at Yadea headquarters in Lahore" },
    blocks: [
      { type: "image", src: "/site/uploads/1796540000_yadea-pakistan-hq-lahore-hifi-team.jpg", width: 1600, height: 1200, alt: "Hifi Marketing & Technologies and Yadea Pakistan teams at Yadea headquarters in Lahore" },
      { type: "paragraph", text: "On 5 December 2026, the leadership of Hifi Marketing & Technologies sat down with the Yadea Pakistan management team at Yadea's headquarters in Lahore. The meeting had one objective: make Yadea the No.1 electric two-wheeler brand in Pakistan. Three months into our partnership, it was time to show the results, measure them against the market and agree the plan for the next quarter." },
      { type: "paragraph", text: "Yadea is widely reported as the world's best-selling electric two-wheeler brand. Hifi Marketing & Technologies is a digital marketing and technology company that builds result-driven campaigns and software for brands across Pakistan, the GCC, Europe and North America. Together, the two teams are building the road to No.1 in one of the fastest-growing electric vehicle markets in the region." },
      { type: "heading", text: "Who Was in the Room" },
      { type: "paragraph", text: "From Hifi Marketing & Technologies, the meeting was led by Engr. Asad B Zaman, Chief Marketing Officer, and Umair Qayyum, Chief Operating Officer, Hifi Marketing & Technologies Asia. From Yadea Pakistan, Alton Cao, Marketing Director, joined with the General Managers and senior directors of Yadea Pakistan's management." },
      { type: "image", src: "/site/uploads/1796540005_yadea-pakistan-leadership-and-hifi-team.jpg", width: 1600, height: 1200, alt: "Yadea Pakistan leadership with Hifi Marketing & Technologies leadership in Lahore" },
      { type: "heading", text: "Three Months of Result-Driven Campaigns" },
      { type: "paragraph", text: "Hifi has managed Yadea Pakistan's Facebook and Instagram since 15 August 2026. Standing at the screen, Asad B Zaman walked the Yadea leadership through every result of the first quarter, comparing the three months under Hifi (15 August to 15 November 2026) with the two months before it. All figures come from Yadea Pakistan's own Meta Business Suite Insights and Ads Manager." },
      { type: "image", src: "/site/uploads/1796540001_asad-b-zaman-presenting-yadea-results.jpg", width: 900, height: 1600, alt: "Asad B Zaman, CMO of Hifi Marketing & Technologies, presenting Yadea Pakistan's campaign results" },
      { type: "paragraph", text: "Total views across Facebook and Instagram reached 93.7 million, up from 10.9 million: 8.6 times the audience of the previous period. Accounts reached grew from 3.4 million to 20.0 million. Page and profile visits more than doubled to 142,400, and Yadea gained 15,300 new followers across both platforms." },
      { type: "image", src: "/site/uploads/1796540002_yadea-meta-results-93-7m-views.jpg", width: 1600, height: 900, alt: "Yadea Pakistan Meta results: 93.7M views, 20.0M accounts reached, 142.4K visits, 15.3K new followers" },
      { type: "heading", text: "More Customers Coming to Yadea on Their Own" },
      { type: "paragraph", text: "Reach only matters when it turns into conversations. Organic message enquiries on Facebook rose 86%, from 383 to 713, showing that more people are now seeking out Yadea without being prompted by an ad. The response team answered 92.7% of conversations, with an average reply time of six minutes and 25 seconds." },
      { type: "heading", text: "Yadea vs the Competition, Head to Head" },
      { type: "paragraph", text: "The team also compared Yadea with a leading competitor channel by channel, using public data from Facebook, TikTok, Instagram, YouTube, search and current offers. The comparison showed where Yadea already leads and where the next gains will come from, from weekly YouTube uploads to stronger search visibility." },
      { type: "image", src: "/site/uploads/1796540003_yadea-vs-evee-head-to-head-review.jpg", width: 1200, height: 1600, alt: "Umair Qayyum, COO of Hifi Marketing & Technologies, explaining the Yadea head-to-head competitor comparison" },
      { type: "heading", text: "Technology That Turns Interest Into Sales" },
      { type: "paragraph", text: "Marketing brings people in; technology makes sure none of them are lost. Hifi presented Yadea ERP, which routes every enquiry to the right dealer and keeps test-ride bookings and after-sales service in one system, so each customer who shows interest is followed up and tracked through to the showroom." },
      { type: "image", src: "/site/uploads/1796540004_hifi-yadea-team-faces.jpg", width: 1600, height: 900, alt: "The Hifi Marketing & Technologies and Yadea Pakistan team behind the Road to No.1 plan" },
      { type: "heading", text: "The Next Three Months: Road to No.1" },
      { type: "paragraph", text: "The two teams agreed the plan for December 2026 to February 2027: more than 20,000 leads for Yadea dealers, over 30 million impressions across Meta, every dealer connected through ERP lead routing, and a wider mix of creators and influencers, SEO and after-sales support. The goal stays the same: make Yadea the No.1 electric two-wheeler brand in Pakistan." },
      { type: "paragraph", text: "The meeting closed with the whole team together in one shout: Global No.1 YADEA. The Global No.1 EV company and the Global No.1 technology company are making Yadea No.1 in Pakistan." },
      { type: "image", src: "/site/uploads/1796540006_global-no1-yadea-team-shout.jpg", width: 1600, height: 1200, alt: "Hifi and Yadea Pakistan teams giving a thumbs up at Yadea headquarters, Lahore" },
      { type: "heading", text: "Road to No.1, in Eight Slides" },
      { type: "paragraph", text: "The whole meeting at a glance: who was there, what the first quarter delivered and where Yadea goes next." },
      { type: "image", src: "/site/uploads/1796540101_carousel-1-cover-global-no1-yadea.jpg", width: 1080, height: 1350, alt: "Slide 1: Road to No.1, Global No.1 YADEA, Hifi and Yadea Pakistan teams at Yadea HQ Lahore" },
      { type: "image", src: "/site/uploads/1796540102_carousel-2-the-meeting-yadea-hq-lahore.jpg", width: 1080, height: 1350, alt: "Slide 2: one objective, make Yadea No.1 in Pakistan, 5 December 2026 in Lahore" },
      { type: "image", src: "/site/uploads/1796540103_carousel-3-in-attendance.jpg", width: 1080, height: 1350, alt: "Slide 3: in attendance, Asad B Zaman, Umair Qayyum, Alton Cao and the Yadea Pakistan leadership" },
      { type: "image", src: "/site/uploads/1796540104_carousel-4-asad-b-zaman-overview.jpg", width: 1080, height: 1350, alt: "Slide 4: Asad B Zaman, CMO, presenting 93.7M views delivered on Facebook and Instagram" },
      { type: "image", src: "/site/uploads/1796540105_carousel-5-first-quarter-results.jpg", width: 1080, height: 1350, alt: "Slide 5: first-quarter results, 93.7M views, 20.0M reached, 142.4K visits, 15.3K new followers" },
      { type: "image", src: "/site/uploads/1796540106_carousel-6-umair-qayyum-head-to-head.jpg", width: 1080, height: 1350, alt: "Slide 6: Umair Qayyum, COO, in the head-to-head review; organic enquiries up 86 percent" },
      { type: "image", src: "/site/uploads/1796540107_carousel-7-road-to-no1-next-three-months.jpg", width: 1080, height: 1350, alt: "Slide 7: the road to No.1, 20,000+ leads and 30M+ impressions in the next three months" },
      { type: "image", src: "/site/uploads/1796540108_carousel-8-making-yadea-no1-in-pakistan.jpg", width: 1080, height: 1350, alt: "Slide 8: the Global No.1 EV company and the Global No.1 technology company are making Yadea No.1 in Pakistan" },
      { type: "heading", text: "Grow Your Brand With Hifi" },
      { type: "paragraph", text: "Want results like these for your brand? Hifi Marketing & Technologies plans and runs result-driven campaigns on Meta, TikTok, Google and YouTube, and builds the software that turns leads into customers. Get in touch with our team to start your own road to No.1." },
    ],
  },
  {
    id: 5,
    slug: "5",
    title: "Driving Global Tech Alliances: Hifi Marketing & Technologies Joins US Business Delegation at RCCI",
    date: "2026-10-24",
    cover: { src: "/site/uploads/1792836929_WhatsApp_Image_2026-09-30_at_1.41.39_PM.jpeg", width: 1363, height: 907 },
    blocks: [
      {
        "type": "image",
        "src": "/site/uploads/1792836792_3267_pasted_1792836767088_983.png",
        "width": 586,
        "height": 781
      },
      {
        "type": "paragraph",
        "text": "In a proud moment for Pakistan's rapidly growing IT industry, delegates from Hifi Marketing & Technologies recently joined a high-powered US Business Delegation at the Rawalpindi Chamber of Commerce and Industry (RCCI). The visit brought together key stakeholders from both nations to explore strategic bilateral trade and technology opportunities, marking another step forward in strengthening economic and digital ties between Pakistan and the United States."
      },
      {
        "type": "paragraph",
        "text": "As global markets continue to shift toward digital-first business models, high-level engagements like this are becoming increasingly important. They open doors for cross-border collaboration, and they give Pakistani companies a platform to demonstrate their capabilities to an international audience. This session was no exception."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836787_7892_pasted_1792836767105_7239.png",
        "width": 586,
        "height": 781
      },
      {
        "type": "heading",
        "text": "Why This Engagement Matters"
      },
      {
        "type": "paragraph",
        "text": "Technology has become the backbone of modern trade. From cloud infrastructure to enterprise software, businesses around the world are looking for reliable partners who can deliver scalable, secure, and cost-effective solutions. Pakistan, with its young and skilled workforce, is well placed to meet this demand."
      },
      {
        "type": "paragraph",
        "text": "Bilateral platforms such as this one help turn that potential into reality. They bring decision-makers from both countries into the same room, build mutual trust, and create the foundation on which long-term commercial relationships are built. For the Pakistani IT sector, every such interaction is an opportunity to move from being seen as a service provider to being recognized as a strategic technology partner."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836783_9001_pasted_1792836767122_1514.png",
        "width": 586,
        "height": 391
      },
      {
        "type": "heading",
        "text": "Facilitated by RCCI and SIFC"
      },
      {
        "type": "paragraph",
        "text": "This high-profile session was jointly facilitated by the Rawalpindi Chamber of Commerce and Industry (RCCI) and the Special Investment Facilitation Council (SIFC), two institutions playing a pivotal role in shaping Pakistan's investment landscape. RCCI has long served as a bridge between local businesses and international trade opportunities, while SIFC was established with a clear mandate to fast-track foreign investment and remove bureaucratic hurdles for global partners looking to enter the Pakistani market."
      },
      {
        "type": "paragraph",
        "text": "Together, these organizations curated an environment where meaningful dialogue could take place, one where local tech leaders and international business representatives could sit across the table and discuss real, actionable opportunities rather than abstract possibilities. For companies like Hifi Marketing & Technologies, this kind of institutional support is invaluable in gaining credibility and visibility on a global scale."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836791_5477_pasted_1792836767141_2861.png",
        "width": 586,
        "height": 781
      },
      {
        "type": "heading",
        "text": "Representing Hifi Marketing on the Global Stage"
      },
      {
        "type": "paragraph",
        "text": "During the session, Hifi Marketing & Technologies' leadership took the opportunity to present the company's cutting-edge custom cloud solutions, a portfolio that has already earned the trust of enterprise-level Multi-National Corporations (MNCs) across the GCC, Europe, and North America. This was not a routine business pitch. It was a statement that Pakistani technology firms are no longer limited to serving local markets but are actively competing and delivering value at a truly global level."
      },
      {
        "type": "paragraph",
        "text": "The presentation highlighted the company's technical depth in cloud infrastructure, scalability, and enterprise-grade custom solutions, areas that are in high demand as businesses worldwide continue their digital transformation journeys. By showcasing real, ongoing partnerships with international MNCs, Hifi Marketing effectively positioned itself as a credible and capable player in the global tech services space."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836780_9048_pasted_1792836767153_349.png",
        "width": 586,
        "height": 390
      },
      {
        "type": "heading",
        "text": "What Sets Custom Cloud Solutions Apart"
      },
      {
        "type": "paragraph",
        "text": "Off-the-shelf software rarely fits the complex needs of large enterprises. Custom cloud solutions are designed around a company's own workflows, security requirements, and growth plans. This gives organizations greater control, better performance, and the flexibility to scale as their business evolves."
      },
      {
        "type": "paragraph",
        "text": "Hifi Marketing & Technologies focuses on exactly this kind of tailored delivery. Its approach combines strong technical expertise with a clear understanding of what enterprise clients expect in terms of reliability, compliance, and long-term support. It is this combination that has helped the company earn the confidence of MNCs across multiple regions."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836791_3411_pasted_1792836767180_6046.png",
        "width": 586,
        "height": 781
      },
      {
        "type": "heading",
        "text": "High-Level B2B Networking and International Partnerships"
      },
      {
        "type": "paragraph",
        "text": "Beyond the formal presentations, one of the most valuable aspects of the event was the high-level B2B networking that took place on the sidelines. The Hifi Marketing team had the opportunity to engage directly with members of the US delegation, exchange insights, and explore potential avenues for future collaboration."
      },
      {
        "type": "paragraph",
        "text": "These face-to-face interactions are often where the real groundwork for partnerships is laid. Formal presentations create awareness, but it is the personal conversations, follow-up discussions, and relationship-building that eventually translate into concrete business deals, joint ventures, and long-term alliances. By actively participating in this networking, Hifi Marketing & Technologies reinforced its commitment to building lasting international partnerships rather than one-off engagements."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836782_2741_pasted_1792836767193_3214.png",
        "width": 586,
        "height": 439
      },
      {
        "type": "heading",
        "text": "Strengthening Pakistan's Digital Reputation"
      },
      {
        "type": "paragraph",
        "text": "Every time a Pakistani company shares a credible success story on an international stage, it changes how the world sees the country's technology sector. Perceptions built on evidence, such as real clients, real projects, and real results, are far more powerful than any marketing campaign."
      },
      {
        "type": "paragraph",
        "text": "Events like this one help replace outdated assumptions with an accurate picture: Pakistan is home to capable engineers, innovative companies, and businesses that are ready to meet global standards."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836784_9282_pasted_1792836767206_7636.png",
        "width": 586,
        "height": 390
      },
      {
        "type": "heading",
        "text": "A Bright Future for Pakistan's IT Industry"
      },
      {
        "type": "paragraph",
        "text": "Events of this nature carry significance far beyond the individual companies involved. Every time a Pakistani tech firm steps onto an international platform and delivers a strong, professional showing, it contributes to reshaping global perceptions of Pakistan's IT ecosystem as a whole. It sends a clear message that the country is home to skilled talent, innovative solutions, and businesses ready to compete on merit."
      },
      {
        "type": "paragraph",
        "text": "Hifi Marketing & Technologies' participation in this US Business Delegation session at RCCI reflects that broader momentum. As Pakistan continues to position itself as an emerging hub for IT and digital services, companies like Hifi Marketing are playing a crucial role in building the bridges, economic, technological, and diplomatic, that will define the next phase of growth for the industry."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836781_2853_pasted_1792836767218_8414.png",
        "width": 586,
        "height": 390
      },
      {
        "type": "heading",
        "text": "Looking Ahead"
      },
      {
        "type": "paragraph",
        "text": "Engagements like these are likely to become more frequent as Pakistan's tech sector matures and international confidence in local capabilities continues to grow. Hifi Marketing & Technologies remains committed to expanding its global footprint, strengthening existing partnerships, and exploring new opportunities with international businesses."
      },
      {
        "type": "paragraph",
        "text": "For Hifi Marketing & Technologies, this session was not just a networking opportunity but a milestone in its journey toward becoming a recognized name in the global custom cloud solutions space."
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836790_3553_pasted_1792836767241_1858.png",
        "width": 586,
        "height": 781
      },
      {
        "type": "image",
        "src": "/site/uploads/1792836782_7869_pasted_1792836767252_1008.png",
        "width": 586,
        "height": 390
      }
    ],
  },
  {
    id: 14,
    slug: "14",
    title: "Hifi Marketing Is Now the Official Digital Marketing Partner of Club X",
    date: "2024-06-03",
    description: "Hifi Marketing signed with Club X, the gym, snooker and lounge opposite NUST Gate 2 in H-13 Islamabad, as its dedicated digital marketing partner.",
    keywords: ["Club X Islamabad", "gym H-13 Islamabad", "gym near NUST", "digital marketing for gyms", "social media marketing Islamabad", "Hifi Marketing & Technologies"],
    cover: {"src": "/site/uploads/1797000040_hifi-club-x-digital-marketing-partner-islamabad-1.jpg", "width": 1282, "height": 1279, "alt": "Club X and Hifi Marketing signing the digital marketing partnership agreement at Club X, Islamabad"},
    blocks: [
      {"type": "image", "src": "/site/uploads/1797000040_hifi-club-x-digital-marketing-partner-islamabad-1.jpg", "width": 1282, "height": 1279, "alt": "Club X and Hifi Marketing signing the digital marketing partnership agreement at Club X, Islamabad"},
      {"type": "paragraph", "text": "There's a specific kind of frustration that hits well-run businesses at a certain stage of growth: you've built something genuinely good, people who walk through your doors love it, and yet somehow the wider city doesn't quite know you exist the way it should. Club X, the gym, snooker, and lounge setup sitting right opposite NUST Gate 2 in H-13, Islamabad, had reached exactly that stage. The floor was solid. The equipment was real. The culture inside the walls was everything a serious training space should be. What was missing was the digital voice to match it."},
      {"type": "paragraph", "text": "On June 3, 2024, Hifi Marketing officially signed a partnership agreement with Club X to handle its digital marketing stepping in as the club's dedicated Digital Marketing Partner. This wasn't a small, symbolic gesture. It was a deliberate decision by a brand that already understood its own value and simply needed the right partner to communicate it properly, and it made that decision by putting pen to paper with Hifi Marketing."},
      {"type": "heading", "text": "Why a Gym Like Club X Needed a Digital Partner in the First Place"},
      {"type": "paragraph", "text": "Club X isn't a generic fitness chain. It's built around two floors of a serious strength and cardio setup, a full lineup of certified trainers, a functional training area for circuit and conditioning work, and somewhat unusually for a gym a full snooker floor and lounge that keeps members around long after their session ends. It's the kind of place built for people who actually show up, not the kind you join in January and abandon by February."},
      {"type": "paragraph", "text": "But here's the thing about being genuinely good at what you do: it doesn't automatically translate into visibility. Islamabad's fitness scene has gotten louder and more crowded every year, and the way people find a gym today has completely shifted. Nobody just walks past a building and decides to join anymore. They scroll first. They check Instagram, they look at reviews, they watch a reel of the training floor before they ever step inside. If a brand isn't showing up in that scroll, it doesn't matter how good the equipment or the coaching is, a huge chunk of potential members will never even know it's an option."},
      {"type": "paragraph", "text": "Club X recognized this shift early and made the call to sign with a dedicated digital marketing partner instead of treating online presence as an afterthought handled by whoever had spare time. That's exactly why Hifi Marketing was brought in through a formal digital marketing agreement between the two brands."},
      {"type": "image", "src": "/site/uploads/1797000041_hifi-club-x-digital-marketing-partner-islamabad-2.jpg", "width": 1142, "height": 823, "alt": "Club X and Hifi Marketing teams on the snooker floor at Club X after the signing"},
      {"type": "heading", "text": "What This Partnership Actually Involves"},
      {"type": "paragraph", "text": "Hifi Marketing's role here isn't to slap generic fitness content onto Club X's pages and call it a strategy. The starting point is understanding what actually makes Club X work: the two-floor training setup, the coaching culture, the snooker floor that gives it a completely different personality from a standard gym, and the location that puts it right at the doorstep of one of Islamabad's busiest student and professional hubs near NUST."},
      {"type": "paragraph", "text": "Once that's understood, the job becomes translating it into a digital identity that feels just as real online as it does when you're standing on the gym floor. In practical terms, that means a more consistent and active presence across social platforms, content built specifically around what makes Club X different rather than templated gym marketing that could belong to literally any fitness brand, and campaigns designed to reach the exact audience in H-13 and the surrounding areas who are actually looking for a serious place to train."},
      {"type": "paragraph", "text": "It also means paying attention to the full journey someone goes through before they ever become a member from the first time they see a post or a reel, to checking out the page, to finally messaging or calling to ask about a session. Every step of that journey is being shaped with intention, not left to chance."},
      {"type": "paragraph", "text": "And none of this runs on guesswork. Every campaign, every piece of content, is treated as something to measure and learn from. What performs well gets built on. What doesn't gets adjusted quickly. That's the difference between a digital presence that just exists and one that's actually working toward something."},
      {"type": "image", "src": "/site/uploads/1797000042_hifi-club-x-digital-marketing-partner-islamabad-3.jpg", "width": 1282, "height": 1276, "alt": "Club X and Hifi Marketing representatives signing the agreement at Club X, H-13 Islamabad"},
      {"type": "heading", "text": "A Local Partnership Between Two Teams Who Understand the City"},
      {"type": "paragraph", "text": "What makes this collaboration stand out is that it's two Islamabad-based teams working together, not an outsourced strategy imported from somewhere that doesn't understand the local audience. Hifi Marketing knows what resonates with people in this city, and Club X knows exactly who walks through its doors and why. That combination tends to produce something that feels authentic rather than recycled."},
      {"type": "paragraph", "text": "For Club X, this partnership is fundamentally about protection and growth protecting the reputation it has already built as a serious training destination in H-13, and growing its reach without diluting what makes it different. For Hifi Marketing, it's a chance to show what focused, strategic digital work can do for a brand that already has real substance behind it."},
    ],
  },
];

export const postById = (id: number) => POSTS.find((p) => p.id === id);
export const postExcerpt = (p: Post, max = 180) => {
  const first = p.blocks.find((b) => b.type === "paragraph");
  const text = first && "text" in first ? first.text : "";
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text;
};
