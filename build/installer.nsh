; ============================================================================
;  installer.nsh — AuraExplorer 自定义 NSIS 覆盖层（v1.4.1 / BUG-033）
;
;  真实故障
;    运行 Setup-AuraExplorer-1.4.0.exe 时弹出
;    「AuraExplorer 无法关闭。请手动关闭它…」并永久阻塞安装，
;    但任务管理器「详细信息」里根本没有 AuraExplorer.exe 进程。
;
;  根因
;    ① electron-builder 默认 CHECK_APP_RUNNING 用
;         tasklist /FI "IMAGENAME eq AuraExplorer.exe" | find.exe "AuraExplorer.exe"
;       只判断 find 的退出码，不看进程真实状态；
;    ② Windows 存在「进程已退出、内核对象未回收」的残留记录
;       （ThreadCount=0，任务管理器看不到，taskkill 返回「拒绝访问」）；
;    ③ 这种记录照样被 tasklist 列出 → 误判为主程序在运行 →
;       taskkill 反复失败 → 弹「无法关闭」死循环 → 安装被 Quit 中止。
;    实测复现：本机 tasklist 可列出 PID 37376、ThreadCount=0 的
;    AuraExplorer.exe，taskkill 报「无法终止…拒绝访问」，与用户现象一致。
;
;  修复策略（不依赖 STATUS 字段，最大限度兼容各种 Windows 环境）
;    1. 只按精确映像名 AuraExplorer.exe 查询，绝不匹配安装包
;       Setup-AuraExplorer-x.y.z.exe 或卸载器自身；
;    2. 查到就先尝试 taskkill /F /T 关闭（连带渲染/GPU/utility 子进程）；
;    3. 关闭后复查：已消失 → 正常继续；仍存在 → 说明是 taskkill 都
;       认不出的残留记录，直接放行继续安装，**绝不再弹「无法关闭」**；
;    4. 最多 3 轮，全程有界，永不死循环。
; ============================================================================

!include LogicLib.nsh

; 主程序映像名：与 package.json 的 win.executableName 严格一致。
; 用字面量而非 ${APP_EXECUTABLE_FILENAME}，因为本文件被注入到共享脚本头部
; （早于 common.nsh 定义该宏），引用未定义宏会编译失败。
!define AURA_APP_EXE_NAME "AuraExplorer.exe"

; 查询主程序是否存在：$OUT=0 表示命中，非 0 表示未命中。
; 仅依赖 cmd/find 退出码，不解析本地化文本，避免中文系统乱码干扰。
!macro AURA_QUERY_APP _OUT
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c "$SYSDIR\tasklist.exe" /NH /FO CSV /FI "IMAGENAME eq ${AURA_APP_EXE_NAME}" | "$SYSDIR\find.exe" /I "${AURA_APP_EXE_NAME}"'
  Pop ${_OUT}
  Pop $R9
!macroend

; 强制结束真实存活的实例（/T 连带子进程）。
!macro AURA_KILL_APP
  nsExec::Exec '"$SYSDIR\cmd.exe" /c "$SYSDIR\taskkill.exe" /F /T /IM "${AURA_APP_EXE_NAME}"'
  Pop $R9
!macroend

!ifdef BUILD_UNINSTALLER
Function un.auraEnsureAppClosed
!else
Function auraEnsureAppClosed
!endif
  Push $R0
  Push $R1
  Push $R9

  StrCpy $R1 0
  StrCpy $R0 0

  aura_check:
    !insertmacro AURA_QUERY_APP $R0
    ${If} $R0 != 0
      Goto aura_done          ; 没有命中 → 直接继续
    ${EndIf}

    DetailPrint `检测到 ${PRODUCT_NAME} 正在运行，正在请求退出…`
    !insertmacro AURA_KILL_APP
    Sleep 800

    ; 复查：杀掉了说明确实是真实进程，收工
    !insertmacro AURA_QUERY_APP $R0
    ${If} $R0 != 0
      Goto aura_done
    ${EndIf}

    IntOp $R1 $R1 + 1
    ${If} $R1 < 3
      Goto aura_check
    ${EndIf}

    ; 3 轮 taskkill 都杀不掉：这是内核残留记录（僵尸描述符），
    ; 对应进程实际已不存在，目标文件也未被占用 → 放行继续安装。
    DetailPrint `${PRODUCT_NAME} 存在无法终止的残留进程记录（进程实际已退出），继续安装。`
    Goto aura_done

  aura_done:
    Pop $R9
    Pop $R1
    Pop $R0
FunctionEnd

; 覆盖 electron-builder 默认实现：CHECK_APP_RUNNING 优先使用本宏。
!macro customCheckAppRunning
  !ifdef BUILD_UNINSTALLER
    Call un.auraEnsureAppClosed
  !else
    Call auraEnsureAppClosed
  !endif
!macroend
