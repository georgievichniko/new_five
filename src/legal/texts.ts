// Автогенерация из docs/LEGAL_DRAFTS_GPT.md (версия для VK). ЧЕРНОВИК — до публикации проверить юристу.
// Подстановки {DEV},{RIGHTS},{EMAIL},{DATE} заполняются из owner.ts.
export type Block = ['h' | 'p', string];
export interface LegalDoc { title: string; blocks: Block[] }
export interface LegalSet { terms: LegalDoc; privacy: LegalDoc; shortTerms: string[]; shortPrivacy: string[] }

export const LEGAL_TEXTS: Record<'ru' | 'en', LegalSet> = {
  "ru": {
    "terms": {
      "title": "Пользовательское соглашение",
      "blocks": [
        [
          "p",
          "Дата редакции: {DATE}"
        ],
        [
          "p",
          "Разработчик: {DEV}"
        ],
        [
          "p",
          "Контакт: {EMAIL}"
        ],
        [
          "h",
          "1. Предмет соглашения"
        ],
        [
          "p",
          "Настоящее соглашение регулирует использование игры «Пять без края» — офлайн-игры в бесконечные крестики-нолики, в которой можно играть против компьютера или второго игрока на одном устройстве. Игра распространяется через платформу VK Mini Apps (ВКонтакте)."
        ],
        [
          "h",
          "2. Условия использования"
        ],
        [
          "p",
          "Игра предоставляется «как есть». Разработчик не гарантирует её бесперебойную работу, отсутствие ошибок или совместимость со всеми устройствами и браузерами. В пределах, допускаемых применимым законодательством, разработчик не несёт ответственности за сбои, вызванные работой устройства, браузера или платформы, а также за временную недоступность игры."
        ],
        [
          "p",
          "Пользователь обязуется использовать игру законно, не копировать и не распространять её материалы без разрешения правообладателя, не пытаться взламывать игру, обходить её технические ограничения или вмешиваться в её работу."
        ],
        [
          "h",
          "3. Права на материалы"
        ],
        [
          "p",
          "Права на оригинальные материалы игры принадлежат {RIGHTS} либо соответствующим правообладателям. Использование материалов за пределами, разрешёнными законом, требует согласия правообладателя."
        ],
        [
          "h",
          "4. Данные и сторонние сервисы"
        ],
        [
          "p",
          "Настройки и незавершённая партия могут сохраняться локально в браузере или хранилище платформы. Платформа может самостоятельно обрабатывать данные пользователей и предоставлять рекламу в соответствии со своими правилами. Подробности изложены в Политике конфиденциальности игры."
        ],
        [
          "h",
          "5. Изменение условий"
        ],
        [
          "p",
          "Разработчик может обновлять настоящее соглашение. Актуальная редакция размещается в месте, предусмотренном для публикации документов игры на соответствующей платформе. Порядок уведомления пользователей и принятия изменений подлежит проверке перед публикацией."
        ],
        [
          "h",
          "6. Связь"
        ],
        [
          "p",
          "По вопросам использования игры и настоящего соглашения: {EMAIL}."
        ]
      ]
    },
    "privacy": {
      "title": "Политика конфиденциальности",
      "blocks": [
        [
          "p",
          "Дата редакции: {DATE}"
        ],
        [
          "p",
          "Разработчик: {DEV}"
        ],
        [
          "p",
          "Контакт: {EMAIL}"
        ],
        [
          "h",
          "1. Общие положения"
        ],
        [
          "p",
          "Эта политика описывает обработку данных при использовании игры «Пять без края» на платформе VK Mini Apps (ВКонтакте)."
        ],
        [
          "h",
          "2. Какие данные обрабатываются"
        ],
        [
          "p",
          "Разработчик не собирает и не хранит персональные данные пользователей на собственных серверах. В игре отсутствуют собственные аккаунты, регистрация, чат и загрузка пользовательского контента."
        ],
        [
          "p",
          "В браузере или хранилище платформы могут сохраняться настройки игры: выбранная тема, уровень сложности, режим, звук и незавершённая партия. Эти данные предназначены для сохранения настроек и продолжения игры. Они не передаются на серверы разработчика; при использовании хранилища платформы обработка может осуществляться самой платформой."
        ],
        [
          "h",
          "3. Данные платформ и реклама"
        ],
        [
          "p",
          "ВКонтакте может самостоятельно обрабатывать данные пользователей в соответствии со своими политиками и условиями. Реклама, в том числе реклама с вознаграждением, показывается средствами соответствующей платформы. Разработчик не получает персональные данные пользователей или рекламодателей от рекламной системы в рамках описанной модели работы игры."
        ],
        [
          "p",
          "Обработка данных платформами регулируется их собственными документами. Пользователю следует ознакомиться с ними отдельно."
        ],
        [
          "h",
          "4. Хранение и удаление"
        ],
        [
          "p",
          "Настройки и незавершённая партия могут оставаться в локальном хранилище браузера или платформы. Для удаления локально сохранённых данных пользователь может очистить данные сайта или игры в соответствующих настройках браузера либо платформы. Названия настроек и доступные способы удаления зависят от используемой среды."
        ],
        [
          "p",
          "Удаление локальных данных не означает автоматического удаления данных, которые могла обработать сама платформа. Для таких данных следует использовать предусмотренные платформой способы управления и удаления."
        ],
        [
          "h",
          "5. Права пользователя и связь"
        ],
        [
          "p",
          "Пользователь может управлять локальными данными через настройки браузера или платформы, а по вопросам настоящей политики обратиться к разработчику: {EMAIL}."
        ],
        [
          "p",
          "Важно: фактический состав данных, обрабатываемых платформами и их рекламными инструментами, определяется правилами соответствующих платформ и используемой интеграцией."
        ]
      ]
    },
    "shortTerms": [
      "Пользовательское соглашение",
      "Используя игру «Пять без края», вы соглашаетесь с условиями её использования. Игра предоставляется «как есть»; запрещены неразрешённое копирование материалов, взлом и вмешательство в работу игры. Настройки и незавершённая партия могут сохраняться в браузере или хранилище платформы. Подробности и контакт разработчика указаны в полном тексте соглашения."
    ],
    "shortPrivacy": [
      "Политика конфиденциальности",
      "Разработчик не собирает и не хранит персональные данные на собственных серверах. Настройки игры и незавершённая партия могут сохраняться локально или в хранилище платформы, а ВКонтакте может обрабатывать данные по собственным правилам и показывать рекламу. Для удаления локальных данных очистите данные сайта или игры в настройках браузера или платформы. Подробности, сведения о разработчике и контакт для вопросов приведены в полной политике."
    ]
  },
  "en": {
    "terms": {
      "title": "Terms of Use",
      "blocks": [
        [
          "p",
          "Revision date: {DATE}"
        ],
        [
          "p",
          "Developer: {DEV}"
        ],
        [
          "p",
          "Contact: {EMAIL}"
        ],
        [
          "h",
          "1. Scope"
        ],
        [
          "p",
          "These Terms govern the use of “Endless Five,” an offline, infinite tic-tac-toe game in which users can play against the computer or another player on the same device. The game is distributed through VK Mini Apps (VKontakte)."
        ],
        [
          "h",
          "2. Use of the Game"
        ],
        [
          "p",
          "The Game is provided “as is.” The Developer does not guarantee uninterrupted operation, error-free performance, or compatibility with every device or browser. To the extent permitted by applicable law, the Developer is not responsible for failures caused by a user's device, browser, or platform, or for temporary unavailability of the Game."
        ],
        [
          "p",
          "Users must use the Game lawfully. They must not copy or distribute its materials without the rights holder’s permission, attempt to hack the Game, bypass its technical restrictions, or interfere with its operation."
        ],
        [
          "h",
          "3. Intellectual Property"
        ],
        [
          "p",
          "Rights to the Game’s original materials belong to {RIGHTS} or the respective rights holders. Uses beyond those permitted by law require the relevant rights holder’s consent."
        ],
        [
          "h",
          "4. Data and Third-Party Services"
        ],
        [
          "p",
          "Game settings and an unfinished game may be stored locally in the browser or in platform storage. The platform may independently process user data and provide advertising under their own rules. Further details are set out in the Game’s Privacy Policy."
        ],
        [
          "h",
          "5. Changes to These Terms"
        ],
        [
          "p",
          "The Developer may update these Terms. The current version will be published in the location designated for the Game’s legal documents on the platform. The notification process and acceptance of changes must be verified before publication."
        ],
        [
          "h",
          "6. Contact"
        ],
        [
          "p",
          "For questions about the Game or these Terms, contact: {EMAIL}."
        ]
      ]
    },
    "privacy": {
      "title": "Privacy Policy",
      "blocks": [
        [
          "p",
          "Revision date: {DATE}"
        ],
        [
          "p",
          "Developer: {DEV}"
        ],
        [
          "p",
          "Contact: {EMAIL}"
        ],
        [
          "h",
          "1. Overview"
        ],
        [
          "p",
          "This Policy describes data handling when using “Endless Five” on VK Mini Apps (VKontakte)."
        ],
        [
          "h",
          "2. Data Handled by the Game"
        ],
        [
          "p",
          "The Developer does not collect or store users’ personal data on its own servers. The Game has no developer-operated accounts, registration, chat, or user-generated content uploads."
        ],
        [
          "p",
          "Game settings — the selected theme, difficulty level, game mode, sound setting, and an unfinished game — may be stored locally in the browser or in platform storage. These data are used to retain settings and allow the user to continue a game. They are not transmitted to the Developer’s servers. If platform storage is used, the platform itself may process the data."
        ],
        [
          "h",
          "3. Platform Data and Advertising"
        ],
        [
          "p",
          "VKontakte may independently process user data under their own policies and terms. Advertising, including rewarded advertising, is provided through the platform. Under the described operating model, the Developer does not receive users’ or advertisers’ personal data from the advertising system."
        ],
        [
          "p",
          "Data processing by the platform is governed by their own documents. Users should review those documents separately."
        ],
        [
          "h",
          "4. Storage and Deletion"
        ],
        [
          "p",
          "Game settings and an unfinished game may remain in the browser’s or platform’s local storage. To remove locally stored data, users can clear the relevant website or game data in their browser or platform settings. Available options and their names depend on the environment being used."
        ],
        [
          "p",
          "Clearing local data does not automatically delete data that may have been processed by the platform. Users should use the platform’s own tools and procedures to manage or delete such data."
        ],
        [
          "h",
          "5. User Rights and Contact"
        ],
        [
          "p",
          "Users can manage locally stored data through their browser or platform settings. Questions about this Policy may be sent to: {EMAIL}."
        ],
        [
          "p",
          "Important: the actual categories of data processed by platforms and their advertising tools depend on the platform’s rules and the integration used by the Game."
        ]
      ]
    },
    "shortTerms": [
      "Terms of Use",
      "By using “Endless Five,” you agree to the Terms of Use. The Game is provided “as is”; unauthorized copying of materials, hacking, and interference with the Game are prohibited. Game settings and an unfinished game may be stored in your browser or in platform storage. The full Terms and the Developer’s contact details are provided in the complete document."
    ],
    "shortPrivacy": [
      "Privacy Policy",
      "The Developer does not collect or store personal data on its own servers. Game settings and an unfinished game may be stored locally or in platform storage, while VKontakte may process data under their own rules and display advertising. To remove locally stored data, clear the relevant website or game data in your browser or platform settings. Further details, the Developer’s information, and contact details are provided in the full Policy."
    ]
  }
};
