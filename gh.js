(function () {
  "use strict";

  var app = document.getElementById("app");
  var pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  var routes = {
    "/": "repository",
    "/login": "login",
    "/platform": "platform",
    "/features/copilot": "assistant",
    "/features/actions": "actions"
  };
  var page = routes[pathname] || "repository";
  var productMenu = {
    Products: ["AI coding tools", "Workflow automation", "Cloud workspaces", "Code security", "Explore all tools"],
    Developers: ["Documentation", "Learning paths", "API reference", "Command line tools", "Community"],
    Businesses: ["Enterprise", "Teams", "Startups", "Education", "Solutions"],
    Resources: ["Topics", "Open source", "Engineering blog", "Customer stories", "Support"]
  };

  function icon(name, cls) {
    var paths = {
      repo: '<path d="M5 3.5h11.5A2.5 2.5 0 0 1 19 6v14H7a3 3 0 0 1-3-3V5a1.5 1.5 0 0 1 1-1.5Z"/><path d="M7 16h12M8 8h7M8 11h5"/>',
      code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
      issue: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      pull: '<path d="M6 4v13M18 7v13M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 17c0 3 4 3 4 0"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
      book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 6v13a3 3 0 0 1 3-3h13M8 7h8M8 10h7"/>',
      menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
      close: '<path d="m6 6 12 12M18 6 6 18"/>',
      branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9c0 6-4 4-8 4"/>',
      chevron: '<path d="m6 9 6 6 6-6"/>',
      cloud: '<path d="M6 18a4 4 0 1 1 .8-7.9A5.5 5.5 0 0 1 17 9a4.5 4.5 0 1 1 1 9Z"/><path d="m9 13-2 2 2 2M15 13l2 2-2 2"/>'
    };
    return '<svg class="' + (cls || "icon") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.repo) + '</svg>';
  }

  function globalHeader(theme) {
    var menus = Object.keys(productMenu).map(function (label) {
      return '<div class="nav-drop"><button class="nav-trigger" type="button" data-menu="' + label + '" aria-expanded="false">' + label + ' ' + icon("chevron", "tiny-icon") + '</button></div>';
    }).join("");
    var mobileNav = Object.keys(productMenu).map(function (label) {
      return '<div class="mobile-nav-row"><button type="button" data-mobile-section="' + label + '" aria-expanded="false">' + label + '<span>+</span></button><div class="mobile-subnav" hidden>' + productMenu[label].map(function (item) { return '<a href="/platform">' + item + '</a>'; }).join("") + '</div></div>';
    }).join("");
    return '<header class="global-header ' + (theme || "") + '" aria-label="Navigation Menu"><h2 class="sr-only">Navigation Menu</h2><div class="global-inner">' +
      '<a class="brand" href="/" aria-label="Code Garden home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span class="brand-name">Code Garden</span></a>' +
      '<nav class="desktop-nav" aria-label="Main navigation">' + menus + '</nav>' +
      '<div class="header-actions"><a class="header-signin" href="/login">Sign in</a><a class="header-signup" href="/login">Create account</a></div>' +
      '<button class="mobile-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false">' + icon("menu") + '</button>' +
      '</div><div class="mobile-panel" hidden><div class="mobile-panel-head"><a class="brand" href="/"><span class="brand-mark"><i></i><i></i><i></i></span><span class="brand-name">Code Garden</span></a><button type="button" class="mobile-close" aria-label="Close navigation">' + icon("close") + '</button></div>' +
      '<div class="mobile-search"><label class="sr-only" for="mobileSearch">Search</label>' + icon("search") + '<input id="mobileSearch" placeholder="Search or jump to…"></div>' + mobileNav + '<div class="mobile-auth"><a href="/login">Sign in</a><a href="/login">Create account</a></div></div></header>';
  }

  function footer(dark) {
    return '<footer class="site-footer ' + (dark ? "footer-dark" : "") + '"><h2 class="sr-only">Footer</h2><div class="footer-inner"><div class="footer-brand"><span class="brand-mark small-mark"><i></i><i></i><i></i></span><span>Code Garden</span><small>Build with the community</small></div><div class="footer-column"><strong>Products</strong><a href="/features/copilot">Coding assistant</a><a href="/features/actions">Automation</a><a href="/platform">Developer platform</a></div><div class="footer-column"><strong>Developers</strong><a href="/platform">Documentation</a><a href="/platform">Learning paths</a><a href="/platform">Community</a></div><div class="footer-column"><strong>Resources</strong><a href="/platform">Open source</a><a href="/platform">Topics</a><a href="/login">Contact</a></div><div class="footer-bottom"><span>© 2026 Code Garden</span><span>Terms · Privacy · Status · Help</span></div></div></footer>';
  }

  function repositoryFooter() {
    return '<footer class="site-footer repo-footer"><h2 class="sr-only">Footer</h2><div class="repo-footer-inner"><span>Code Garden</span><nav aria-label="Footer navigation"><a href="/platform">Platform</a><a href="/features/copilot">Tools</a><a href="/features/actions">Automation</a><a href="/login">Sign in</a></nav></div></footer>';
  }

  function repoPage() {
    var dirs = [
      ["doc", "Add cycle analysis notes", "6 years ago", "Documentation and background notes"],
      ["src", "Add analysis implementation", "6 years ago", "Source files"],
      ["scripts", "Add preprocessing helpers", "6 years ago", "Small utility scripts"],
      ["README.md", "Document project workflow", "6 years ago", "Project overview and expected data layout"],
      ["LICENSE", "Add project license", "6 years ago", "License information"],
      [".gitignore", "Ignore generated data", "6 years ago", "Common generated files"],
      ["requirements.txt", "List analysis packages", "6 years ago", "Python dependencies"],
      ["environment.yml", "Record analysis environment", "6 years ago", "Environment setup"],
      ["setup.py", "Prepare package metadata", "6 years ago", "Project configuration"],
      ["scripts/preprocess.py", "Prepare tracked observations", "6 years ago", "Data preprocessing"],
      ["src/cycle_features.py", "Describe cycle features", "6 years ago", "Analysis helpers"]
    ];
    var fileRows = dirs.map(function (row, i) {
      return '<div class="file-row" data-filename="' + row[0].toLowerCase() + '"><span class="file-icon ' + (i < 3 ? "folder-icon" : "") + '">' + (i < 3 ? "▰" : "▤") + '</span><a href="#readme" class="file-name">' + row[0] + '</a><span class="file-message">' + row[1] + '</span><time>' + row[2] + '</time></div>';
    }).join("");
    var tabs = '<button class="repo-tab active">' + icon("code") + ' Code</button><button class="repo-tab">' + icon("issue") + ' Issues</button><button class="repo-tab">' + icon("pull") + ' Pull requests</button><button class="repo-tab">' + icon("cloud") + ' Automations</button><button class="repo-tab">' + icon("grid") + ' Projects</button><button class="repo-tab hide-mid">Security</button><button class="repo-tab hide-mid">Insights</button><button class="repo-more" type="button" aria-label="More items" title="More items" data-menu="More items" aria-expanded="false">More items ' + icon("chevron", "tiny-icon") + '</button>';
    return globalHeader("header-dark") +
      '<main id="content" class="repository-main">' +
      '<section class="repo-band"><div class="repo-band-inner"><a href="/" class="repo-home">Research</a><span class="slash">/</span><a href="/" class="repo-owner">cycle-lab</a><span class="slash">/</span><strong>menstrual_cycle_analysis</strong><span class="public-pill">Public</span><div class="repo-band-actions"><button class="subtle-button">' + icon("issue") + ' Notifications</button><button class="subtle-button">Star <b>☆</b> <span>24</span></button><button class="subtle-button">Fork <span>8</span></button></div></div></section>' +
      '<section class="repo-title"><div class="repo-title-inner"><div><div class="breadcrumb-small">Research repository</div><h1><a href="/">cycle-lab</a> <span>/</span> <b>menstrual_cycle_analysis</b></h1><p>Open tools for studying self-tracked menstrual-cycle data.</p></div><div class="repo-title-links"><a href="#readme">★ Star</a><a href="#files">↗ Fork</a></div></div></section>' +
      '<section class="repo-prelude"><div class="repo-prelude-inner"><div class="repo-summary-card"><div class="summary-heading"><span class="summary-dot"></span><strong>Repository overview</strong><span class="summary-meta">Updated recently</span></div><div class="summary-chart" role="img" aria-label="Repository activity illustration"><span style="height:24%"></span><span style="height:38%"></span><span style="height:34%"></span><span style="height:58%"></span><span style="height:50%"></span><span style="height:71%"></span><span style="height:61%"></span><span style="height:83%"></span><span style="height:74%"></span><span style="height:100%"></span><span style="height:80%"></span><span style="height:92%"></span></div><div class="summary-footer"><span>Default branch <b>master</b></span><span>11 files</span><span>Python project</span></div></div><div class="repo-about"><h2>About</h2><p>Tools and notes for exploring patterns in tracked cycle records.</p><div class="topic-list"><span>health-data</span><span>research</span><span>python</span></div><div class="about-stats"><span>☆ <b>24</b> stars</span><span>◉ <b>8</b> forks</span><span>◷ Updated 6 years ago</span></div></div></div></section>' +
      '<nav class="repo-tabs" aria-label="Repository navigation"><h2 class="sr-only">Repository navigation</h2>' + tabs + '</nav>' +
      '<section class="repo-toolbar" id="files"><nav class="sr-only" aria-label="Repository files navigation"><h2>Repository files navigation</h2><a href="#readme">Folders and files</a></nav><div class="branch-tools"><button class="branch-button" type="button" data-menu="master" aria-expanded="false">' + icon("branch") + '<span>master</span>' + icon("chevron", "tiny-icon") + '</button><button class="branch-count">Branches <b>1</b></button><button class="branch-count">Tags <b>0</b></button></div><div class="file-tools"><label class="file-search">' + icon("search") + '<input id="fileSearch" type="search" placeholder="Go to file" aria-label="Find a file"></label><button class="subtle-button">Add file ' + icon("chevron", "tiny-icon") + '</button><button class="code-button" type="button" data-menu="Code" aria-expanded="false">' + icon("code") + ' Code ' + icon("chevron", "tiny-icon") + '</button></div></section>' +
      '<div class="repo-main"><section class="repo-files-column"><div class="commit-summary"><span class="avatar-mini">C</span><b>cycle-lab</b><span>Document analysis workflow</span><span class="commit-id">a1b2c3d</span><time>6 years ago</time><a href="#readme">History</a></div><div class="file-list" id="fileList">' + fileRows + '</div><article class="readme" id="readme"><h2 class="sr-only">Folders and files</h2><div class="readme-head">' + icon("book") + '<strong>README.md</strong><span>Plain text</span></div><div class="readme-content"><h1>Characterization and analysis of self-tracked menstrual cycle data</h1><h2 class="sr-only">Present directories</h2><h2 class="sr-only">doc</h2><h2 class="sr-only">src</h2><h2 class="sr-only">scripts</h2><h2 class="sr-only">History</h2><p>This project explores longitudinal cycle observations using a reproducible analysis workflow. Notes on predictive cycle lengths, symptoms, and mobile analysis are grouped by directory.</p><h2>Present directories</h2><div class="tree-panel"><code>menstrual_cycle_analysis/</code><code>├── doc/</code><code>├── src/</code><code>├── scripts/</code><code>├── data/</code><code>├── preprocessed_data/</code><code>└── results/</code></div><h2>Expected directory structure and content</h2><p>Place source records in the data folder. Prepared tables and derived summaries are kept separately so results can be regenerated.</p><div class="data-grid"><div><span class="data-glyph">▤</span><strong>data</strong><small>Original observations</small></div><div><span class="data-glyph">▧</span><strong>preprocessed_data</strong><small>Validated tables</small></div><div><span class="data-glyph">▥</span><strong>results</strong><small>Charts and exports</small></div></div><h2>Analysis workflow</h2><ol><li>Review and prepare the recorded observations.</li><li>Run the analysis scripts to create derived tables.</li><li>Inspect the summary charts and exported results.</li></ol><h2>Reproducibility</h2><p>Keep source data separate from generated files. Record package versions and rerun the documented steps when the input data changes.</p><div class="readme-callout"><strong>Note</strong><p>Cycle estimates are descriptive research outputs and are not medical advice.</p></div><h2>Reference</h2><p>Use the project folders above as the starting point for analysis and documentation.</p></div></article></section><aside class="repo-sidebar"><section><h2>About</h2><p>Methods and scripts for studying self-tracked menstrual cycle observations.</p><a href="#readme">Read project overview</a></section><section><h2>Resources</h2><a href="#readme">Readme</a><a href="#files">Activity</a><a href="#files">Custom properties</a></section><section><h2>Stars</h2><p>24 people starred this repository.</p><h2>Watchers</h2><p>3 people are following updates.</p><h2>Forks</h2><p>8 copies to explore.</p></section><section><h2>Latest commit</h2><p><b>cycle-lab</b> refreshed project notes</p><small>6 years ago</small></section><section><h2>Languages</h2><div class="language-bar"><i></i></div><p><span class="language-dot"></span> Python 100%</p></section></aside></div>' +
      '<div class="repo-floating-menu" hidden></div></main>' + repositoryFooter();
  }

  function loginPage() {
    return '<div class="login-layout"><header class="login-header"><a class="login-mark" href="/" aria-label="Code Garden home"><span class="brand-mark"><i></i><i></i><i></i></span></a></header><main class="login-page"><h1>Sign in</h1><form class="login-card" id="loginForm"><label for="loginUser">Username or email address</label><input id="loginUser" name="username" autocomplete="username"><div class="password-label"><label for="loginPassword">Password</label><a href="#forgot">Forgot password?</a></div><input id="loginPassword" name="password" type="password" autocomplete="current-password"><button class="login-submit" type="submit">Sign in</button><p class="login-status" role="status" hidden></p></form><div class="login-passkey"><span>New here?</span> <a href="/login">Create an account</a></div><div class="login-alt"><button type="button" id="passkeyButton">Sign in with a passkey</button><button type="button" id="appleButton">Continue with another provider</button></div></main><footer class="login-page-footer"><nav class="login-footer" aria-label="Footer navigation"><a href="#terms">Terms</a><a href="#privacy">Privacy</a><a href="#security">Security</a><a href="#contact">Contact</a><a href="#cookies">Manage cookies</a></nav></footer></div>';
  }

  function visualPanel(kind) {
    if (kind === "code") return '<div class="visual-panel code-visual"><div class="visual-window"><div class="window-top"><i></i><i></i><i></i><span>cycle-analysis.py</span></div><div class="code-lines"><b>01</b><span><em>import</em> cycle_data</span><b>02</b><span>records = cycle_data.load()</span><b>03</b><span>summary = analyze(records)</span><b>04</b><span>plot(summary)</span></div><div class="mini-chart"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span></div>';
    return '<div class="visual-panel flow-visual"><div class="flow-stage"><div class="flow-node">Commit<br><small>source update</small></div><span class="flow-line"></span><div class="flow-node">Build<br><small>checks pass</small></div><span class="flow-line"></span><div class="flow-node">Release<br><small>ready to ship</small></div></div><div class="flow-status"><i></i>All checks completed <span>2m ago</span></div><span class="orbit orbit-one"></span></div>';
  }

  function platformPage() {
    var featureGroups = [
      ["Repositories", "Keep source files, discussions and project history together.", "repo"],
      ["Issues and projects", "Organize work, track progress and coordinate teams.", "issue"],
      ["Pull requests and review", "Share proposed changes and discuss them clearly.", "pull"],
      ["Workflow automation", "Run repeatable checks alongside your project.", "cloud"]
    ];
    return globalHeader("header-light") + '<main class="marketing light-marketing platform-page" id="content"><section class="platform-hero"><div class="hero-copy"><span class="eyebrow">A connected developer platform</span><h1>Build, plan and ship together</h1><p>Bring project code, collaboration and automation into one shared workspace.</p><div class="hero-buttons"><a class="button-green" href="/login">Start building</a><a class="button-outline" href="#platform-features">Explore the platform</a></div><div class="hero-note"><span>●</span> For teams, maintainers and open projects</div></div><div class="platform-art" role="img" aria-label="Illustration of a shared project workspace"><div class="art-window"><div class="art-toolbar"><i></i><i></i><i></i><span>project overview</span></div><div class="art-sidebar"><b></b><b></b><b></b><b></b></div><div class="art-content"><div class="art-title"></div><div class="art-row"><i></i><span></span><b></b></div><div class="art-row"><i></i><span></span><b></b></div><div class="art-row"><i></i><span></span><b></b></div><div class="art-graph"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div></div><span class="art-orb"></span></div></section><section class="platform-section" id="platform-features"><div class="section-heading"><span class="eyebrow">One place for your work</span><h2>Keep work around your code connected</h2><p>Find the tools you need through each step of the development process.</p></div><div class="feature-grid">' + featureGroups.map(function (item) { return '<article class="platform-card"><span class="feature-icon">' + icon(item[2]) + '</span><h3>' + item[0] + '</h3><p>' + item[1] + '</p><a href="/login">Learn more →</a></article>'; }).join("") + '</div></section><section class="platform-section agents-section"><div class="section-heading"><span class="eyebrow">Flexible ways to work</span><h2>Set up tools for the way you work</h2><p>Connect your existing workflow and choose the tools that fit each task.</p></div><div class="agent-grid"><article class="agent-card"><div class="agent-icon">A</div><h3>Bring your tools</h3><p>Connect services and work from the same project context.</p><a href="/features/copilot">Explore coding tools →</a></article><article class="agent-card"><div class="agent-icon">↔</div><h3>Coordinate work</h3><p>Review work, track progress and keep the team in sync.</p><a href="/features/actions">Explore automation →</a></article><article class="agent-card"><div class="agent-icon">+</div><h3>Find integrations</h3><p>Extend projects with services that support your team.</p><a href="/login">Browse integrations →</a></article></div></section><section class="platform-section community-section"><div class="community-copy"><span class="eyebrow">Open collaboration</span><h2>Build with the open source community</h2><p>Explore shared projects, learn from maintainers and contribute improvements in the open.</p><a class="text-link" href="/login">Discover projects →</a></div><div class="community-art" role="img" aria-label="Illustration of open-source collaboration"><div class="community-card"><span class="avatar-stack"><i>C</i><i>D</i><i>E</i></span><strong>Community activity</strong><div class="activity-line"></div><div class="activity-line short"></div><div class="activity-line"></div><div class="activity-line mid"></div></div></div></section><section class="platform-section integrations-section"><div class="section-heading"><span class="eyebrow">Work together</span><h2>Bring your team into the same flow</h2><p>Keep code review, project planning and communication close to the work.</p></div><div class="agent-grid"><article class="agent-card"><div class="agent-icon">✓</div><h3>Review changes</h3><p>Share feedback and follow changes from proposal to merge.</p><a href="/login">See collaboration tools →</a></article><article class="agent-card"><div class="agent-icon">▦</div><h3>Plan a project</h3><p>Turn goals into clear tasks and visible progress.</p><a href="/login">Explore project planning →</a></article><article class="agent-card"><div class="agent-icon">⌘</div><h3>Connect services</h3><p>Keep the tools your team relies on connected.</p><a href="/login">Browse integrations →</a></article></div></section><section class="platform-section explore-section"><div class="section-heading"><span class="eyebrow">Explore more</span><h2>Tools for every stage of a project</h2></div><div class="feature-grid"><article class="platform-card"><span class="feature-icon">{ }</span><h3>Developer tools</h3><p>Build and review work in the tools you already use.</p></article><article class="platform-card"><span class="feature-icon">◷</span><h3>Reliable automation</h3><p>Run repeatable checks alongside each update.</p></article></div></section><section class="platform-section platform-join"><div><span class="eyebrow">Made for builders</span><h2>Join a community that builds together</h2><p>Start a project, share ideas and learn from other developers.</p><a class="button-green" href="/login">Create an account</a></div></section></main>' + footer(false);
  }

  function assistantPage() {
    var cards = ["Start from a task", "Run parallel work", "Continue across devices", "Automate recurring tasks", "Review local changes", "Prepare a code review"];
    return globalHeader("header-dark") + '<main class="marketing dark-marketing assistant-page" id="content"><section class="dark-hero"><div class="dark-hero-copy"><span class="eyebrow">A coding companion</span><h1>More focus for the work that matters</h1><p>Explore a set of tools that helps you move from a question to a reviewed change.</p><div class="hero-buttons"><a class="button-white" href="/login">Try the preview</a><a class="dark-link" href="#assistant-work">See how it works →</a></div><div class="surface-links"><a href="#assistant-work">Desktop app</a><a href="#assistant-work">Command line</a><a href="#assistant-work">Editor</a></div></div>' + visualPanel("code") + '</section><section class="dark-section" id="assistant-work"><div class="dark-section-heading"><span class="eyebrow">Across your workflow</span><h2>Work from task to merge</h2><p>Keep context nearby from the first request through the final review.</p></div><div class="dark-card-grid">' + cards.map(function (x, i) { return '<article class="dark-card"><span class="card-index">0' + (i + 1) + '</span><h3>' + x + '</h3><p>Keep useful context close and make the next step easier to understand.</p><a href="/login">Learn more →</a></article>'; }).join("") + '</div></section><section class="dark-section model-section"><div class="dark-section-heading"><span class="eyebrow">Flexible models</span><h2>Choose an approach for each task</h2><p>Use a quick suggestion or bring a model that fits your workflow.</p></div><div class="model-panels"><article><span class="model-orb"></span><h3>Automatic suggestions</h3><p>Get a helpful starting point based on the work in front of you.</p></article><article><span class="model-orb violet"></span><h3>Tools that fit your team</h3><p>Adjust instructions and connect services around your project.</p></article></div></section><section class="dark-section extension-section"><div class="dark-section-heading"><span class="eyebrow">Make it your own</span><h2>Extend the workspace</h2></div><div class="extension-grid"><div><b>01</b><strong>Start with a repository</strong><p>Keep project guidance near the code.</p></div><div><b>02</b><strong>Add team instructions</strong><p>Share conventions and useful context.</p></div><div><b>03</b><strong>Connect services</strong><p>Bring related tools into your workflow.</p></div></div></section><section class="dark-section resources-section"><div class="dark-section-heading"><span class="eyebrow">Learn and explore</span><h2>Get more from your coding workspace</h2><p>Short guides and practical examples help you get started.</p></div><div class="dark-card-grid"><article class="dark-card"><span class="card-index">GUIDE</span><h3>Bring useful context</h3><p>Organize project notes and helpful instructions.</p></article><article class="dark-card"><span class="card-index">VIDEO</span><h3>See a workflow in action</h3><p>Follow a sample task from planning through review.</p></article><article class="dark-card"><span class="card-index">TIPS</span><h3>Explore new tools</h3><p>Find practical ways to adapt your setup.</p></article><article class="dark-card"><span class="card-index">DOCS</span><h3>Understand the options</h3><p>Review clear guidance for common tasks.</p></article></div></section><section class="dark-section pricing-section"><div class="dark-section-heading"><span class="eyebrow">Plans</span><h2>Choose a way to get started</h2></div><div class="price-grid"><article><h3>Free</h3><p>Explore the basics with a personal workspace.</p><a href="/login">Start free →</a></article><article><h3>Pro</h3><p>More tools for everyday individual projects.</p><a href="/login">Compare options →</a></article><article><h3>Team</h3><p>Shared controls for collaborative work.</p><a href="/login">See team options →</a></article><article><h3>Enterprise</h3><p>Flexible controls for larger organizations.</p><a href="/login">Contact the team →</a></article></div></section><section class="dark-section faq-section"><div class="dark-section-heading"><span class="eyebrow">Questions</span><h2>Frequently asked questions</h2></div><div class="faq-list"><details><summary>Where can these tools be used?</summary><p>Use them in supported editors, on the command line or in a browser.</p></details><details><summary>Can teams use their own guidance?</summary><p>Yes. Add project notes that explain conventions and preferred workflows.</p></details><details><summary>Can I choose how a task is handled?</summary><p>Choose an available tool or follow an automatic suggestion.</p></details></div></section><section class="dark-cta"><h2>Build what comes next</h2><p>Explore a new way to move from idea to working code.</p><a class="button-white" href="/login">Get started</a></section></main>' + footer(true);
  }

  function actionsPage() {
    var features = ["Matrix builds", "Any language", "Live logs", "Built-in secret store", "Multi-container testing", "Scheduled runs"];
    return globalHeader("header-dark") + '<main class="marketing dark-marketing actions-page" id="content"><section class="dark-hero actions-hero"><div class="dark-hero-copy"><span class="eyebrow">Workflow automation</span><h1>Build and deliver with confidence</h1><p>Automate repeatable checks and release tasks using flexible project workflows.</p><div class="hero-buttons"><a class="button-white" href="/login">Get started</a><a class="dark-link" href="#hosted-runners">Explore workflows →</a></div><div class="hero-note dark-note"><span>✓</span> Run checks where your code lives</div></div>' + visualPanel("flow") + '</section><section class="dark-section" id="hosted-runners"><div class="dark-section-heading"><span class="eyebrow">Hosted runners</span><h2>Run workflows on the tools you already use</h2><p>Choose an environment, run your checks and review every step.</p></div><div class="runner-grid">' + features.map(function (x, i) { return '<article class="runner-card"><span class="runner-check">' + (i + 1) + '</span><h3>' + x + '</h3><p>Configure a repeatable workflow and review its result in one place.</p></article>'; }).join("") + '</div></section><section class="dark-section workflow-section"><div class="dark-section-heading"><span class="eyebrow">From change to release</span><h2>Automate work around every update</h2></div><div class="workflow-steps"><article><b>01</b><h3>Choose an event</h3><p>Start a workflow when a project changes.</p></article><article><b>02</b><h3>Run checks</h3><p>Test your work in a consistent environment.</p></article><article><b>03</b><h3>Share a result</h3><p>Make the outcome easy for the team to review.</p></article></div></section><section class="dark-section marketplace-section"><div class="dark-section-heading"><span class="eyebrow">Reusable workflows</span><h2>Start with a useful building block</h2><p>Adapt existing tasks to fit your repository and team.</p></div><div class="marketplace-cards"><article><span class="market-icon">↗</span><h3>Build and test</h3><p>Run quality checks with each proposed update.</p></article><article><span class="market-icon">⬡</span><h3>Package a release</h3><p>Prepare a consistent release when work is ready.</p></article></div></section><section class="dark-section runner-details"><div class="dark-section-heading"><span class="eyebrow">More ways to automate</span><h2>Build workflows that fit your project</h2><p>Use reusable steps, helpful checks and clear run history.</p></div><div class="marketplace-cards"><article><span class="market-icon">↻</span><h3>Reuse common steps</h3><p>Share dependable patterns with the rest of the team.</p></article><article><span class="market-icon">⌁</span><h3>Review every run</h3><p>Follow the logs and understand what happened.</p></article></div></section><section class="dark-section workflow-resources"><div class="dark-section-heading"><span class="eyebrow">Resources</span><h2>Build a stronger workflow</h2></div><div class="runner-grid"><article class="runner-card"><span class="runner-check">1</span><h3>Start with a template</h3><p>Use a simple example as a starting point.</p></article><article class="runner-card"><span class="runner-check">2</span><h3>Add project checks</h3><p>Run quality steps on each update.</p></article><article class="runner-card"><span class="runner-check">3</span><h3>Prepare a release</h3><p>Make routine delivery easier to repeat.</p></article></div></section><section class="dark-cta"><h2>Make your next release smoother</h2><p>Set up a workflow that handles the repeatable work.</p><a class="button-white" href="/login">Start building</a></section></main>' + footer(true);
  }

  var content = page === "login" ? loginPage() : page === "platform" ? platformPage() : page === "assistant" ? assistantPage() : page === "actions" ? actionsPage() : repoPage();
  app.innerHTML = content;
  document.title = page === "login" ? "Sign in — Code Garden" : page === "platform" ? "Developer platform — Code Garden" : page === "assistant" ? "Coding tools — Code Garden" : page === "actions" ? "Workflow automation — Code Garden" : "menstrual_cycle_analysis — Code Garden";

  function closeMenus() {
    document.querySelectorAll(".active-menu").forEach(function (el) { el.remove(); });
    document.querySelectorAll("[aria-expanded='true']").forEach(function (el) { el.setAttribute("aria-expanded", "false"); });
  }
  function openDropdown(control, label) {
    closeMenus();
    control.setAttribute("aria-expanded", "true");
    if (label === "master") {
      var dialog = document.createElement("div");
      dialog.className = "active-menu branch-overlay";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-label", "Switch branches or tags");
      dialog.innerHTML = '<div class="branch-dialog"><div class="branch-dialog-head"><span>Switch branches or tags</span><button type="button" aria-label="Close">×</button></div><div class="branch-dialog-search"><input type="search" placeholder="Find a branch" aria-label="Find a branch"></div><div class="branch-options"><button class="branch-option" type="button">✓ <span>master</span></button><button class="branch-option" type="button">　<span>main</span></button><button class="branch-option" type="button">　<span>develop</span></button><a class="branch-option" href="#files">View all branches →</a></div></div>';
      document.body.appendChild(dialog);
      dialog.addEventListener("click", function (event) { if (event.target === dialog || event.target.closest(".branch-dialog-head button")) closeMenus(); });
      dialog.querySelectorAll(".branch-option button,button.branch-option").forEach(function (item) { item.addEventListener("click", function () { var labelNode = control.querySelector("span"); if (labelNode) labelNode.textContent = item.querySelector("span").textContent; closeMenus(); }); });
      return;
    }
    var menu = document.createElement("div");
    menu.className = "active-menu dropdown-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    var items = productMenu[label] || (label === "Code" ? ["Clone with HTTPS", "Open in desktop app", "Download archive"] : ["Projects", "Security", "Insights", "Settings"]);
    menu.innerHTML = '<div class="menu-title">' + label + '</div>' + (label === "Code" ? '<div class="clone-details"><strong>Clone</strong><p>Use a local copy of this project.</p><div class="clone-url">https://code-garden.example/cycle-lab/menstrual_cycle_analysis.git</div><button type="button" class="copy-clone">Copy URL</button></div>' : '') + items.map(function (x) { return '<button type="button" role="menuitem">' + x + '</button>'; }).join("");
    control.parentElement.appendChild(menu);
    var copyButton = menu.querySelector(".copy-clone");
    if (copyButton) copyButton.addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText("https://code-garden.example/cycle-lab/menstrual_cycle_analysis.git"); copyButton.textContent = "Copied"; });
    menu.querySelectorAll("button").forEach(function (item) { item.addEventListener("click", closeMenus); });
  }
  document.querySelectorAll("[data-menu]").forEach(function (control) {
    control.addEventListener("click", function (event) {
      event.stopPropagation();
      if (control.getAttribute("aria-expanded") === "true") { closeMenus(); return; }
      openDropdown(control, control.getAttribute("data-menu"));
    });
  });
  document.addEventListener("click", function (event) { if (!event.target.closest(".active-menu")) closeMenus(); });
  document.addEventListener("keydown", function (event) { if (event.key === "Escape") closeMenus(); });

  var toggle = document.querySelector(".mobile-toggle");
  var mobilePanel = document.querySelector(".mobile-panel");
  var mobileClose = document.querySelector(".mobile-close");
  function setMobile(open) {
    if (!mobilePanel || !toggle) return;
    mobilePanel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("menu-open", open);
  }
  if (toggle) toggle.addEventListener("click", function () { setMobile(mobilePanel.hidden); });
  if (mobileClose) mobileClose.addEventListener("click", function () { setMobile(false); });
  document.querySelectorAll("[data-mobile-section]").forEach(function (button) {
    button.addEventListener("click", function () {
      var panel = button.nextElementSibling;
      var open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
      button.querySelector("span").textContent = open ? "−" : "+";
    });
  });

  var fileSearch = document.getElementById("fileSearch");
  if (fileSearch) fileSearch.addEventListener("input", function () {
    var query = fileSearch.value.trim().toLowerCase();
    document.querySelectorAll(".file-row").forEach(function (row) { row.hidden = !row.dataset.filename.includes(query); });
  });
  var loginForm = document.getElementById("loginForm");
  if (loginForm) loginForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var status = loginForm.querySelector(".login-status");
    status.textContent = "This local preview does not connect to an account.";
    status.hidden = false;
  });
  ["passkeyButton", "appleButton"].forEach(function (id) {
    var button = document.getElementById(id);
    if (button) button.addEventListener("click", function () { var status = document.querySelector(".login-status"); status.textContent = "Account sign-in is not connected in this preview."; status.hidden = false; });
  });
})();
