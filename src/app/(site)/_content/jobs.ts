// Open roles shown on the careers pages. Copied from the old hifimarketing.co job board (snapshot of 2026-10-31).
// Applications sent from these pages are saved in the ERP (HR > Job applications) with the role's id and title.
export type JobSection = { heading: string; paragraphs: string[]; items: string[] };
export type Job = { id: number; title: string; department: string; location: string; type: string; workplace: string | null; sections: JobSection[] };

export const JOBS: Job[] = [
  {
    "id": 29,
    "title": "Project Manager",
    "department": "Project Management",
    "location": "Rawalpindi / Islamabad",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Hifi Marketing & Technologies Pvt Ltd is hiring an onsite Project Manager for its Corporate (North) office in Rawalpindi / Islamabad. The Project Manager plans, runs and delivers multiple Client projects from start to finish, working with internal teams and Clients to meet project goals. Fresh graduates are welcome to apply."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "Plan, execute, and oversee multiple projects from start to finish",
          "Coordinate with internal teams and clients to ensure project goals are met",
          "Monitor project timelines, budgets, and deliverables",
          "Develop strategies to improve workflow, productivity, and team performance",
          "Prepare reports and ensure smooth project delivery"
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Fresh graduates are welcome to apply",
          "Minimum: Intermediate qualification",
          "Preferred: Bachelor’s/Master’s in Business Administration, Project Management, or a related field"
        ]
      },
      {
        "heading": "Must Have Skills",
        "paragraphs": [],
        "items": [
          "Project Planning & Execution",
          "Team Leadership & Coordination",
          "Client Communication & Reporting",
          "Time Management & Problem Solving",
          "Strong Communication & Analytical Thinking",
          "MS Office / Social Media Management"
        ]
      },
      {
        "heading": "How to Apply",
        "paragraphs": [
          "Apply with the form on this page, or send your resume to 0316 5325 724 or careers@hifimarketing.co. Office hours are 9:00 AM to 6:30 PM (PKT)."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 28,
    "title": "WordPress Developer",
    "department": "Development / IT",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "Remote",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are looking for an experienced WordPress Developer responsible for designing, developing, customizing, and maintaining WordPress websites. The ideal candidate should have strong technical knowledge, attention to detail, and the ability to create responsive, user-friendly, and high-performing websites."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "Develop and maintain WordPress websites, customize themes and plugins, integrate APIs and third-party tools, ensure mobile responsiveness and cross-browser compatibility, troubleshoot technical issues, optimize website performance and security, and collaborate with the design and marketing teams to implement website updates and improvements."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Minimum 2 years of relevant WordPress development experience, with strong knowledge of WordPress, PHP, HTML, CSS, JavaScript, . Experience with Elementor or similar page builders, theme customization, plugin development/integration, API integration, responsive design, and website optimization is required. Strong problem-solving, communication, and time-management skills are preferred."
        ]
      }
    ]
  },
  {
    "id": 27,
    "title": "Tiktok Meta Ads Manager",
    "department": "Digital Marketing / Performance Marketing",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are looking for a skilled and results-driven Tiktok Meta Ads Manager to manage and optimize Facebook,Tiktok and Instagram advertising campaigns. The ideal candidate should have strong knowledge of Meta Ads Manager, audience targeting, campaign optimization, and performance tracking."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "Plan, create, manage, and optimize Meta ad campaigns; conduct audience and competitor research; monitor campaign performance and budgets; analyze results and provide regular reports; and continuously improve campaigns to achieve better leads, conversions."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Proven experience with Facebook,Tiktok &amp; Instagram Ads, strong understanding of Meta Ads Manager, audience targeting, retargeting, analytics, and campaign optimization. Good communication skills, analytical thinking, and the ability to work independently are required."
        ]
      }
    ]
  },
  {
    "id": 26,
    "title": "CSR",
    "department": "Customer Service / Client Relations",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are looking for a professional, customer-focused, and motivated Customer Service Representative to join our team. The ideal candidate will be responsible for communicating with customers, understanding their needs, resolving inquiries and complaints, and providing timely and effective support. The role requires excellent communication skills, a positive attitude, and the ability to build strong relationships with customers while maintaining a high standard of service."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Customer Service Representative will handle customer inquiries through calls, emails, messages, and other communication channels; provide accurate information about products and services; resolve customer complaints and concerns professionally; follow up with customers to ensure their issues are properly addressed; maintain customer records and update relevant information; coordinate with internal departments when required; and ensure a positive customer experience while meeting company service standards."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates should have at least an Intermediate qualification; a Bachelor’s degree will be preferred. Previous experience in customer service, sales, or a similar role is an advantage. Strong verbal and written communication skills, good problem-solving abilities, basic computer knowledge, and proficiency in MS Office are required. The candidate should be confident, polite, patient, well-organized, and capable of handling customers professionally in a fast-paced working environment."
        ]
      }
    ]
  },
  {
    "id": 25,
    "title": "Accounting Coordinator",
    "department": "Finance And Accounting",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "The Accounting Coordinator will be responsible for supporting the company’s day-to-day accounting and financial operations. The role involves maintaining accurate financial records, processing invoices and payments, preparing financial documents, assisting with reconciliations, monitoring accounts payable and receivable, and supporting the accounting team with financial reporting and administrative tasks."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Accounting Coordinator will maintain and update accounting records, process invoices and payment documents, assist with accounts payable and receivable, perform bank and account reconciliations, prepare financial reports and summaries, monitor outstanding payments, maintain proper financial documentation, coordinate with internal departments, and provide general support to the accounting and finance team."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates must have at least a BBA degree, preferably with a specialization in Accounting or Finance, and CAA (Certificate in Accounting and Auditing) or equivalent professional qualification. Previous experience in accounting or finance will be preferred. Strong knowledge of accounting principles, MS Excel, and accounting software is required. The candidate should have excellent attention to detail, strong organizational and communication skills, accuracy in handling financial information, and the ability to meet deadlines while maintaining confidentiality and professionalism."
        ]
      }
    ]
  },
  {
    "id": 24,
    "title": "Account Manager",
    "department": "Finance And Accounting",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "The Account Manager will be responsible for managing client accounts, maintaining strong professional relationships, understanding client requirements, and ensuring the successful delivery of services. The role involves coordinating with internal teams, handling client communication, monitoring projects and deliverables, resolving issues, and ensuring client satisfaction while supporting business growth and retention."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Account Manager will manage and maintain client relationships, communicate with clients regarding requirements and updates, coordinate with creative and operational teams to ensure timely delivery, prepare and follow up on proposals and quotations, monitor project progress and deadlines, address client concerns professionally, maintain accurate account records, identify opportunities for upselling or business development, and ensure a high level of client satisfaction."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates should have a CA or ACCA qualification with relevant experience in accounting, finance, account management, or a similar role. Strong knowledge of accounting and financial principles, excellent communication and interpersonal skills, analytical and problem-solving abilities, and strong attention to detail are required. The candidate should be proficient in MS Excel and accounting software, capable of managing multiple accounts and deadlines, and able to maintain confidentiality and professionalism in a fast-paced work environment."
        ]
      }
    ]
  },
  {
    "id": 23,
    "title": "BDE (Business Development Executive)",
    "department": "Sales and Business Development",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Operating within the Sales ; Business Development department, a Business Development Executive (BDE) drives organizational growth by identifying new market opportunities, cultivating client relationships, and securing profitable business deals. Serving as a crucial link between the company and potential clients, the BDE is tasked with building a sustainable sales pipeline and driving revenue growth."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The BDE is primarily responsible for generating qualified leads through market research, cold outreach, and professional networking. They conduct initial discovery meetings to identify prospective client needs, deliver tailored product or service pitches, draft formal proposals, and negotiate contract terms to close sales. Additionally, the BDE manages ongoing relationships with existing accounts to foster long-term retention and upsell opportunities, all while meticulously tracking sales activities and pipeline progress within a CRM system."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates for this role typically require a Bachelor’s degree in Business Administration, Marketing, or a related field, alongside one to three years of demonstrated experience in B2B sales or business development. Success in this role demands outstanding verbal and written communication skills, confident pitching abilities, strong negotiation tactics, and proficiency with modern CRM software. Ultimately, the position requires a resilient, goal-driven professional who thrives in target-oriented environments and excels at building strong business partnerships."
        ]
      }
    ]
  },
  {
    "id": 22,
    "title": "Python Developer",
    "department": "IT/ Software Development",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "Remote",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking a skilled Python Developer to join our engineering team and build scalable, secure, and robust software solutions. In this role, you will design, develop, and deploy server-side applications, integrate third-party APIs, and optimize backend systems for high performance. You will collaborate closely with frontend developers, product managers, and database administrators to turn business requirements into clean, efficient code."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "As a Python Developer, you will write clean, testable, and reusable code while maintaining high standards for performance and security. You will design rest APIs, construct and optimize database queries, and troubleshoot production issues to ensure uptime and seamless user experiences. Additionally, you will participate in code reviews, implement automated testing suites, and work alongside DevOps engineers to streamline deployment pipelines and scale backend infrastructure."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "The ideal candidate holds a degree in Computer Science, Software Engineering, or equivalent experience, backed by 2–4+ years of hands-on experience in Python software development. You should demonstrate strong proficiency in popular web frameworks such as Django, Flask, or FastAPI, alongside solid expertise in relational and non-relational databases like PostgreSQL, MySQL, or MongoDB. Strong knowledge of RESTful API design, object-oriented design patterns, version control via Git, and basic familiarity with Docker or cloud platforms (AWS, GCP, or Azure) are essential."
        ]
      }
    ]
  },
  {
    "id": 21,
    "title": "Python Developer",
    "department": "IT/ Software Development",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking a skilled Python Developer to join our engineering team and build scalable, secure, and robust software solutions. In this role, you will design, develop, and deploy server-side applications, integrate third-party APIs, and optimize backend systems for high performance. You will collaborate closely with frontend developers, product managers, and database administrators to turn business requirements into clean, efficient code."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "As a Python Developer, you will write clean, testable, and reusable code while maintaining high standards for performance and security. You will design rest APIs, construct and optimize database queries, and troubleshoot production issues to ensure uptime and seamless user experiences. Additionally, you will participate in code reviews, implement automated testing suites, and work alongside DevOps engineers to streamline deployment pipelines and scale backend infrastructure."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "The ideal candidate holds a degree in Computer Science, Software Engineering, or equivalent experience, backed by 2–4+ years of hands-on experience in Python software development. You should demonstrate strong proficiency in popular web frameworks such as Django, Flask, or FastAPI, alongside solid expertise in relational and non-relational databases like PostgreSQL, MySQL, or MongoDB. Strong knowledge of RESTful API design, object-oriented design patterns, version control via Git, and basic familiarity with Docker or cloud platforms (AWS, GCP, or Azure) are essential."
        ]
      }
    ]
  },
  {
    "id": 20,
    "title": "Finance Coordinator",
    "department": "Finance And Accounting",
    "location": "Rawalpindi",
    "type": "Internship",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking a detail-oriented and analytical Finance Coordinator to oversee daily financial operations, manage transactional workflows, and support budget tracking. In this role, you will handle core accounting functions including invoicing, expense processing, payroll support, and accounts payable/receivable to ensure accuracy and regulatory compliance. You will collaborate closely with internal departments, external vendors, and senior leadership to maintain financial integrity, track operational costs, and streamline reporting processes across the organization."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Finance Coordinator manages day to day financial operations by processing invoices, managing accounts payable and receivable, reconciling bank statements, and assisting with payroll administration. Working directly with the finance and operations teams, they monitor department budgets, track expense reports, and prepare accurate monthly, quarterly, and annual financial statements. Additionally, they enforce internal financial controls, assist with audit preparation, resolve billing discrepancies, and maintain meticulous financial records to support strategic decision making."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates must possess a Bachelor’s degree in Finance, Accounting, Business Administration, or a related field, combined with 2 to 4 years of hands-on experience in financial coordination or accounting operations. Proficiency in accounting software (such as QuickBooks, SAP, or Xero) and advanced Microsoft Excel skills including pivot tables and financial modeling are essential. Strong attention to detail, robust analytical capabilities, and excellent verbal and written communication skills are required to effectively manage budgets, navigate compliance standards, and collaborate across teams."
        ]
      }
    ]
  },
  {
    "id": 19,
    "title": "Senior Finance Coordinator",
    "department": "Finance And Accounting",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "Hybrid",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking a detail-oriented and analytical Finance Coordinator to oversee daily financial operations, manage transactional workflows, and support budget tracking. In this role, you will handle core accounting functions including invoicing, expense processing, payroll support, and accounts payable/receivable to ensure accuracy and regulatory compliance. You will collaborate closely with internal departments, external vendors, and senior leadership to maintain financial integrity, track operational costs, and streamline reporting processes across the organization."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Finance Coordinator manages day-to-day financial operations by processing invoices, managing accounts payable and receivable, reconciling bank statements, and assisting with payroll administration. Working directly with the finance and operations teams, they monitor department budgets, track expense reports, and prepare accurate monthly, quarterly, and annual financial statements. Additionally, they enforce internal financial controls, assist with audit preparation, resolve billing discrepancies, and maintain meticulous financial records to support strategic decision making."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates must possess a Master’s degree in Finance, Accounting, Business Administration (MBA), or a related discipline, alongside a professional Chartered Accountant (CA) certification (will Prefer) . Applicants should have 2 to 4+ years of hands-on experience in financial coordination, auditing, or core accounting operations. Advanced proficiency in accounting software (such as QuickBooks, SAP, or Xero) and high-level Microsoft Excel expertise are required, alongside exceptional analytical skills and strict attention to detail for managing compliance and organizational budgets."
        ]
      }
    ]
  },
  {
    "id": 17,
    "title": "Senior Graphic Designer",
    "department": "Creative Graphic Designer",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking an experienced and creative Senior Graphic Designer to conceptualize, design, and oversee high-impact visual solutions across our digital and print channels. In this role, you will lead creative projects from ideation to delivery, maintain and elevate our brand identity, and mentor junior design team members/interns to maintain top-quality deliverables."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "The Senior Graphic Designer leads the creation and execution of high-impact visual content across digital and print channels while safeguarding overall brand consistency. Working closely with marketing and leadership teams, they transform strategic concepts into compelling graphics, social media assets, and marketing collateral under tight deadlines. Additionally, they oversee design workflows, establish visual guidelines, and mentor junior team members to maintain exceptional creative quality across all deliverables."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Candidates must hold a Bachelor’s degree in Graphic Design, Visual Communication, or a related field, alongside 3 to 5+ years of proven professional design experience. A strong portfolio demonstrating mastery in branding, typography, digital media, and expert proficiency in Adobe Creative Suite (Photoshop, Illustrator, InDesign) and Figma is required. Excellent visual communication, project management, and cross-functional collaboration skills are essential for this role."
        ]
      }
    ]
  },
  {
    "id": 16,
    "title": "Video Editing Expert",
    "department": "Editing",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are seeking a highly creative, skilled, and detail-oriented Professional Video Editor to join our creative team on-site. If you have a passion for visual storytelling, a deep understanding of pacing and rhythm, and the ability to turn raw footage into high-converting, engaging cinematic content, we want you! In this role, you will work closely with our production and marketing teams to produce high-quality videos for social media, advertising campaigns, and brand initiatives. Attribute Details Position Professional Video Editor (Full-Time) Location In-House (On-site) Timings 10:00 AM to 6:00 PM Compensation Competitive Salary (Based on Experience) + Performance Bonuses Benefits Paid Leaves &amp;amp; Punctuality Allowance 💎 Perks &amp;amp; Benefits Financial Growth: A highly competitive salary package supplemented by Performance Bonuses to reward your hard work and creativity. Time Off: Generous allocation of Paid Leaves to ensure a healthy work-life balance. Reliability Reward: A dedicated Punctuality Allowance for team members who consistently respect timing and scheduling. State-of-the-Art Gear: Access to a high-end, in-house editing setup designed to streamline your workflow."
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "Assemble &amp;amp; Edit: Seamlessly edit raw footage into polished, high-quality videos (commercials, social media content, promos, and corporate videos).",
          "Audio &amp;amp; Sound Design: Enhance videos with sound design, sound effects, voiceovers, and appropriate background music.",
          "Color Grading &amp;amp; Effects: Apply professional color correction, grading, transitions, and basic motion graphics/VFX to elevate production value.",
          "Storytelling: Structure narrative flow and pacing to ensure the video aligns with the brand’s voice and campaign objectives.",
          "Collaboration &amp;amp; Delivery: Work closely with directors, content creators, and marketing teams to meet deadlines and export videos in various formats optimized for different platforms."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Proven Experience: 2+ years of professional video editing experience with a strong, diverse portfolio/showreel.",
          "Software Mastery: Expert-level skills in industry-standard software (e.g., Adobe Premiere Pro, After Effects, or DaVinci Resolve).",
          "Technical Knowledge: Deep understanding of video formats, codecs, aspect ratios, and export settings for different digital platforms.",
          "Creativity &amp;amp; Speed: Ability to work efficiently under tight deadlines without compromising on visual quality.",
          "Punctuality &amp;amp; Discipline: High professionalism, respect for studio timings, and strong organizational skills."
        ]
      }
    ]
  },
  {
    "id": 15,
    "title": "Graphic Designer Intern",
    "department": "Creative Designing",
    "location": "Rawalpindi",
    "type": "Full-time",
    "workplace": "Remote",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "We are looking for a creative, detail-oriented, and enthusiastic Graphic Designer Intern to join our growing team. If you have a passion for visual storytelling, a sharp eye for aesthetics, and want to build a stellar portfolio with real-world projects, this is the perfect opportunity for you! As a remote intern, you will collaborate closely with our team to create engaging visual content while refining your design skills under professional mentorship.📋 Role Overview Attribute Details Position Graphic Designer Intern Location100% Remote (Work from Home)Duration3 Months Timings10:00 AM to 5:30 PM Stipend 10,000PKR per month"
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "During this 3-month internship, you will:",
          "Create Visual Content: Design eye-catching social media posts, stories, banners, and digital marketing materials.",
          "Support Branding: Assist in maintaining and executing brand guidelines across various digital platforms.",
          "Collaborate: Work closely with the marketing and content teams to brainstorm and bring creative concepts to life.",
          "Edit &amp; Refine: Perform basic photo editing, resizing, and retouching as needed.",
          "Incorporate Feedback: Adapt and iterate on designs based on constructive feedback from senior team members."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "Software Skills: Proficiency in Adobe Photoshop and Adobe Illustrator (knowledge of Canva, Figma, or Premiere Pro is a plus!).",
          "Portfolio: A basic portfolio or sample drive demonstrating your design style and creativity.",
          "Attention to Detail: A strong sense of layout, color theory, typography, and visual balance.",
          "Tech Readiness: Access to a reliable laptop/computer and a stable high-speed internet connection.",
          "Communication: Good communication skills and the ability to meet deadlines in a remote work environment."
        ]
      }
    ]
  },
  {
    "id": 14,
    "title": "Paid Ads Campaign Expert (Meta, Google and TikTok)",
    "department": "Digital Marketing",
    "location": "Rawalpindi, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Hifi Marketing and Technologies is looking for a data-driven and results-oriented Paid Ads Campaign Expert to join our growing team in Rawalpindi. In this role, you will be responsible for planning, executing, and optimizing high-performing paid media campaigns across Meta, Google, TikTok, and Snapchat. The ideal candidate possesses a deep understanding of media buying, audience targeting, A/B testing, and conversion rate optimization (CRO). You will manage performance marketing budgets to maximize ROI/ROAS, generate high-quality leads, and scale our digital footprint. If you live and breathe analytics, performance metrics, and creative ad strategies, we want you on board!"
        ],
        "items": []
      },
      {
        "heading": "Key Responsibilities",
        "paragraphs": [],
        "items": [
          "Plan, set up, and launch paid ad campaigns across Meta (Facebook &amp;amp; Instagram), Google, TikTok, and Snapchat.",
          "Conduct continuous A/B testing of ad creatives, copy, bidding strategies, and target audiences to maximize ROAS.",
          "Perform thorough audience research and build highly targeted custom and lookalike audiences.",
          "Track, analyze, and report on campaign performance metrics (KPIs like CPC, CPA, CTR, and ROI) daily.",
          "Work closely with the creative and content teams to brainstorm and develop high-converting ad copy and visual assets.",
          "Manage ad budgets effectively, scaling winning campaigns while cutting underperforming ones.",
          "Stay up to date with the latest trends, algorithm changes, and best practices across all major paid advertising platforms."
        ]
      },
      {
        "heading": "Requirements",
        "paragraphs": [],
        "items": [
          "* *Experience:* Proven experience managing successful paid ad campaigns on Meta, Google, TikTok, and Snapchat (agency experience is a big plus).",
          "* *Technical Skills:* Strong proficiency with Meta Ads Manager, Google Ads (Search, Performance Max, Display), TikTok Ads Manager, and Snapchat Ads Manager.",
          "* *Analytical Mindset:* Expert at interpreting data dashboards, setting up tracking pixels, and translating numbers into actionable marketing strategies.",
          "* *Communication:* Excellent written and verbal communication skills for crafting compelling ad copies and communicating insights.",
          "* *Education:* Bachelor's/Master’s degree in Marketing, Media Sciences, Business, or a related field is preferred (relevant certifications from Google/Meta are highly valued)."
        ]
      }
    ]
  },
  {
    "id": 2,
    "title": "Senior Python Developer",
    "department": "Cluster Head",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Experienced Python developer needed for enterprise projects."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 3,
    "title": "Senior Graphic Designer",
    "department": "Global Marketing and Business Development",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Creative graphic designer with 5+ years experience."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 4,
    "title": "Trainee Functional Consultant",
    "department": "Cluster Head",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Fresh graduates with strong analytical skills."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 5,
    "title": "Software Engineer - Python",
    "department": "Development",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Python developer with Django experience."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 6,
    "title": "NLP Engineer - Arabic Language Focus",
    "department": "Human Assets",
    "location": "Riyadh, Saudi Arabia",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "NLP specialist with Arabic language expertise."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 7,
    "title": "Senior Data Scientist",
    "department": "Data Science",
    "location": "Riyadh, Saudi Arabia",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Senior Data Scientist with 5+ years experience."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 8,
    "title": "Software Engineer - MERN",
    "department": "Cluster Head",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "MERN stack developer for web applications."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 9,
    "title": "Software Engineer - Ruby on Rails",
    "department": "Development",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Ruby on Rails developer with 3+ years experience."
        ],
        "items": []
      }
    ]
  },
  {
    "id": 10,
    "title": "Associate Software Engineer - ROR",
    "department": "Cluster Head",
    "location": "Lahore, Punjab, Pakistan",
    "type": "Full-time",
    "workplace": "On-site",
    "sections": [
      {
        "heading": "Description",
        "paragraphs": [
          "Entry level Ruby on Rails developer."
        ],
        "items": []
      }
    ]
  }
];

export const jobById = (id: number) => JOBS.find((j) => j.id === id);
export const jobSummary = (j: Job) => j.sections.find((s) => s.heading === "Description")?.paragraphs[0] ?? "";
