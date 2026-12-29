# Spec Delta

## ADDED Requirements

### Requirement: Linux game secret uses a private persistent key
Linux runtime SHALL хранить игровой пароль в Settings v2 как ciphertext через отдельный provider; при первом сохранении backend атомарно создаёт отдельный key-файл в постоянном dataDirectory. Key-файл SHALL быть доступен только UID backend-контейнера. Windows DPAPI provider и ciphertext SHALL NOT меняться или автоматически мигрироваться.

#### Scenario: Linux key file is created on first secret use
- **WHEN** оператор впервые сохраняет игровой пароль в Linux runtime
- **THEN** backend создаёт ключ в постоянном dataDirectory с доступом только UID контейнера и сохраняет пароль как ciphertext

#### Scenario: Linux key file is missing or unreadable
- **WHEN** Linux runtime не может прочитать ключ для существующего ciphertext
- **THEN** секрет остаётся заблокированным и не сбрасывается в пустой пароль

#### Scenario: Windows ciphertext is opened by Linux runtime
- **WHEN** Linux runtime встречает Windows DPAPI ciphertext
- **THEN** он не пытается расшифровать или автоматически заменить его и требует явного ввода нового пароля
