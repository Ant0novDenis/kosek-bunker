; Kosek Бункер — дополнения к установщику NSIS (electron-builder).
; Разрешаем входящие подключения для игры по локальной сети: TCP 47800 (страница и игра)
; и UDP 47801 (поиск хоста). Те же правила добавляет кнопка в приложении (src/main/firewall.ts).

!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name=KosekBunker-TCP-47800'
  nsExec::Exec 'netsh advfirewall firewall delete rule name=KosekBunker-UDP-47801'
  nsExec::Exec 'netsh advfirewall firewall add rule name=KosekBunker-TCP-47800 dir=in action=allow protocol=TCP localport=47800 profile=any enable=yes'
  nsExec::Exec 'netsh advfirewall firewall add rule name=KosekBunker-UDP-47801 dir=in action=allow protocol=UDP localport=47801 profile=any enable=yes'
!macroend

!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name=KosekBunker-TCP-47800'
  nsExec::Exec 'netsh advfirewall firewall delete rule name=KosekBunker-UDP-47801'
!macroend
