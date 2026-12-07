package br.com.singlebroker;

import jakarta.annotation.PreDestroy;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import util.BackupMySql;

@Component
public class BackupLifecycle {
    @EventListener(ApplicationReadyEvent.class)
    public void startDailyBackup() { BackupMySql.iniciar(); }

    @PreDestroy
    public void stopDailyBackup() { BackupMySql.encerrar(); }
}
