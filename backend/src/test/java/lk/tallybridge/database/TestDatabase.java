package lk.tallybridge.database;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.concurrent.atomic.AtomicInteger;

import com.zaxxer.hikari.HikariDataSource;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Starts a real, temporary PostgreSQL for tests. Tests never touch your own database.
 *
 * <p>Starting PostgreSQL is slow, so it starts once. Each Spring application still gets its own empty database.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestDatabase {

	private static final AtomicInteger NEXT_DATABASE = new AtomicInteger(1);

	/** Created on first use, and stopped when the tests end. */
	private static final class Server {

		static final EmbeddedPostgres POSTGRES = start();

		private static EmbeddedPostgres start() {
			try {
				// Do not wait for the disk. That only matters after a power cut, and this data is thrown away.
				return EmbeddedPostgres.builder()
						.setServerConfig("fsync", "off")
						.setServerConfig("full_page_writes", "off")
						.start();
			}
			catch (IOException ex) {
				throw new UncheckedIOException(ex);
			}
		}

	}

	/** Reuses connections like the real application does. Opening a new one for every query is slow. */
	@Bean
	HikariDataSource dataSource() {
		String name = "test_" + NEXT_DATABASE.getAndIncrement();
		new JdbcTemplate(Server.POSTGRES.getPostgresDatabase()).execute("create database " + name);
		HikariDataSource pool = new HikariDataSource();
		pool.setDataSource(Server.POSTGRES.getDatabase("postgres", name));
		return pool;
	}

}
