# CHANGELOG

## Не выпущено
- Устойчивость ИИ: защита от некорректных опций (radius), 6 новых тестов по итогам ревью (53 теста всего).
- Три уровня сложности ИИ (easy/medium/hard), выбор в меню; тесты на уровни (47 тестов всего).
- Сборка игры: main.ts связывает AppUI + BoardView + ядро + TurnController; scripts/build-single.mjs собирает dist/index.html (одна страница) для проверки в браузере.
- Ядро: Board (разреженное поле), WinChecker (4 направления, 5+), GameState (реализует GameView), ИИ средней сложности; 35 тестов (vitest).
- UI: BoardView и Theme (от ChatGPT, проверены Claude). i18n ru/en. Черновик текстов для каталогов.
- Каркас репозитория, документы SPEC / RULES / DECISIONS / ROADMAP / GPT_PROMPTS.
