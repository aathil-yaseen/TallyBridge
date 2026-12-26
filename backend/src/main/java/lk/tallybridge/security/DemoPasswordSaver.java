package lk.tallybridge.security;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** When the application starts, saves the hash of each demo password that is new or changed. */
@Component
@EnableConfigurationProperties(DemoPasswords.class)
class DemoPasswordSaver implements ApplicationRunner {

	private final DemoPasswords passwords;
	private final PasswordEncoder encoder;
	private final JdbcClient jdbc;

	DemoPasswordSaver(DemoPasswords passwords, PasswordEncoder encoder, JdbcClient jdbc) {
		this.passwords = passwords;
		this.encoder = encoder;
		this.jdbc = jdbc;
	}

	@Override
	public void run(ApplicationArguments args) {
		passwords.demoPasswords().forEach(this::save);
	}

	private void save(String username, String password) {
		boolean unchanged = jdbc.sql("select password_hash from app_user where username = ? and password_hash is not null")
				.param(username)
				.query(String.class)
				.optional()
				.filter(hash -> encoder.matches(password, hash))
				.isPresent();
		if (unchanged) {
			return;
		}
		int updated = jdbc.sql("update app_user set password_hash = ? where username = ?")
				.params(encoder.encode(password), username)
				.update();
		if (updated == 0) {
			throw new IllegalStateException("There is a demo password for " + username + ", but no such user");
		}
	}

}
